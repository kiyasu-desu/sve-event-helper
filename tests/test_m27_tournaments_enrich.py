"""Offline tests for M27 bounded-concurrency enrich_active() and remote_busy."""
from __future__ import annotations

import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True


def _load_server(import_root: Path):
    env = {
        "SVE_DATA_DIR": str(import_root / "data"),
        "SVE_SETTINGS_FILE": str(import_root / "settings.json"),
        "SVE_APP_KEY": "TESTSECRET",
    }
    with patch.dict(os.environ, env, clear=False):
        spec = importlib.util.spec_from_file_location("sve_m27_server", ROOT / "app/client/server.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules["sve_m27_server"] = module
        spec.loader.exec_module(module)
        return module


def _make_account(srv, uid: int = 10001, version: int = 1):
    acc = srv.Account(
        name="测试账号",
        nickname="测试账号",
        uid=uid,
        sessionid="TESTSECRET",
        deviceid="synthetic-device",
        user_agent="test-agent",
        version=version,
    )
    acc._verified_identity = (acc.sessionid, acc.deviceid, acc.account_id)
    acc._verified_official_uid = uid
    return acc


def _closed_window():
    win = Mock()
    win.is_open.return_value = False
    win.kind = "daily"
    win.describe.return_value = "每日 16:00~23:59"
    win.opens_at.return_value = None
    return win


class M27EnrichConcurrencyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.import_dir = tempfile.TemporaryDirectory(prefix="sve-m27-import-")
        cls.addClassCleanup(cls.import_dir.cleanup)
        cls.srv = _load_server(Path(cls.import_dir.name))

    def test_real_sveclient_enriches_concurrently_up_to_max_workers(self):
        srv = self.srv
        acc = _make_account(srv)
        client = srv.SveClient(acc, base="https://sve.example.com/api")
        items = [
            {"tournament_id": f"ev-{i}", "group": "open", "status": "可报名", "player_num": None}
            for i in range(6)
        ]

        lock = threading.Lock()
        active = 0
        peak = 0
        barrier = threading.Barrier(2, timeout=2.0)

        def fake_request_inner(self_client, method, path, *, params=None, body=None, with_session=True):
            nonlocal active, peak
            if path == "/urs/info":
                return {"status": "success", "item": {"id": 10001}}
            with lock:
                active += 1
                if active > peak:
                    peak = active
            try:
                try:
                    barrier.wait()
                except threading.BrokenBarrierError:
                    pass
                time.sleep(0.05)
                tid = path.rsplit("/", 1)[-1]
                return {
                    "status": "success",
                    "item": {
                        "tournament_id": tid,
                        "zh_user_status": "可报名",
                        "player_num": 5,
                        "max_player_number": 16,
                    },
                }
            finally:
                with lock:
                    active -= 1

        with patch.object(srv.SveClient, "_request_inner", autospec=True, side_effect=fake_request_inner), \
                patch.object(srv, "window_from_detail", return_value=_closed_window()):
            srv.enrich_active(client, items, cap=24, max_workers=4)

        self.assertGreaterEqual(peak, 2, "enrich_active must execute concurrently on real SveClient")
        self.assertLessEqual(peak, 4, "enrich_active must respect max_workers cap")
        for row in items:
            self.assertEqual(5, row["player_num"])
            self.assertEqual(16, row["max_player_number"])
            self.assertEqual("每日 16:00~23:59", row["window"])
            self.assertFalse(row["is_open"])

    def test_single_detail_failure_does_not_abort_others_and_preserves_makeup(self):
        srv = self.srv
        acc = _make_account(srv)
        client = srv.SveClient(acc, base="https://sve.example.com/api")
        items = [
            {"tournament_id": "bad", "group": "open", "status": "可报名", "player_num": None},
            {"tournament_id": "makeup", "group": "checkin", "status": "签到中-未报名", "player_num": None},
            {"tournament_id": "ok", "group": "bookable", "status": "可预约", "player_num": None},
        ]

        def fake_request_inner(self_client, method, path, *, params=None, body=None, with_session=True):
            if path == "/urs/info":
                return {"status": "success", "item": {"id": 10001}}
            tid = path.rsplit("/", 1)[-1]
            if tid == "bad":
                raise srv.SveError("upstream timeout")
            if tid == "makeup":
                return {
                    "status": "success",
                    "item": {
                        "zh_user_status": "签到中-未报名",
                        "player_num": 3,
                        "max_player_number": 24,
                        "checkin_time": 1000,
                        "start_time": 2000,
                        "end_time": 3000,
                        "tournament_state": "pending",
                        "rule_config": {"id": 2},
                    },
                }
            return {
                "status": "success",
                "item": {"zh_user_status": "可预约", "player_num": 1, "max_player_number": 8},
            }

        with patch.object(srv.SveClient, "_request_inner", autospec=True, side_effect=fake_request_inner), \
                patch.object(srv, "window_from_detail", return_value=_closed_window()):
            srv.enrich_active(client, items, cap=24, max_workers=4)

        by_id = {x["tournament_id"]: x for x in items}
        self.assertIsNone(by_id["bad"]["player_num"])
        self.assertEqual("open", by_id["makeup"]["group"])
        self.assertTrue(by_id["makeup"]["makeup"])
        self.assertTrue(by_id["makeup"]["is_open"])
        self.assertEqual(1, by_id["ok"]["player_num"])
        self.assertEqual(8, by_id["ok"]["max_player_number"])

    def test_retired_or_version_changed_account_discards_stale_results(self):
        srv = self.srv
        for mutate in ("retire", "bump_version"):
            with self.subTest(mutate=mutate):
                acc = _make_account(srv, version=1)
                client = srv.SveClient(acc, base="https://sve.example.com/api")
                items = [
                    {"tournament_id": "a", "group": "open", "status": "可报名", "player_num": None},
                    {"tournament_id": "b", "group": "open", "status": "可报名", "player_num": None},
                ]

                def fake_request_inner(self_client, method, path, *, params=None, body=None, with_session=True):
                    if mutate == "retire":
                        acc._retired = True
                    else:
                        acc.version = 2
                    return {
                        "status": "success",
                        "item": {"zh_user_status": "可报名", "player_num": 9, "max_player_number": 16},
                    }

                with patch.object(srv.SveClient, "_request_inner", autospec=True, side_effect=fake_request_inner), \
                        patch.object(srv, "window_from_detail", return_value=_closed_window()):
                    srv.enrich_active(client, items, cap=24, max_workers=2)

                for row in items:
                    self.assertIsNone(row["player_num"])

    def test_priority_and_cap_respected(self):
        srv = self.srv
        acc = _make_account(srv)
        client = srv.SveClient(acc, base="https://sve.example.com/api")
        items = [
            {"tournament_id": "ended-1", "group": "ended", "status": "已结束", "player_num": None},
            {"tournament_id": "mine-1", "group": "mine", "status": "已报名", "player_num": None},
            {"tournament_id": "book-1", "group": "bookable", "status": "可预约", "player_num": None},
            {"tournament_id": "open-1", "group": "open", "status": "可报名", "player_num": None},
            {"tournament_id": "chk-1", "group": "checkin", "status": "签到中-未报名", "player_num": None},
        ]
        seen = []
        lock = threading.Lock()

        def fake_request_inner(self_client, method, path, *, params=None, body=None, with_session=True):
            tid = path.rsplit("/", 1)[-1]
            with lock:
                seen.append(tid)
            return {"status": "success", "item": {"player_num": 2, "max_player_number": 8}}

        with patch.object(srv.SveClient, "_request_inner", autospec=True, side_effect=fake_request_inner), \
                patch.object(srv, "window_from_detail", return_value=_closed_window()):
            srv.enrich_active(client, items, cap=2, max_workers=2)

        self.assertEqual({"chk-1", "open-1"}, set(seen))
        self.assertNotIn("ended-1", seen)

    def test_malformed_non_dict_detail_payload_skipped_without_crashing(self):
        srv = self.srv
        acc = _make_account(srv)
        client = srv.SveClient(acc, base="https://sve.example.com/api")
        items = [
            {"tournament_id": "bad-shape", "group": "open", "status": "可报名", "player_num": None},
            {"tournament_id": "good", "group": "open", "status": "可报名", "player_num": None},
        ]

        def fake_request_inner(self_client, method, path, *, params=None, body=None, with_session=True):
            tid = path.rsplit("/", 1)[-1]
            if tid == "bad-shape":
                return {"status": "success", "item": ["not-a-dict"]}
            return {"status": "success", "item": {"zh_user_status": "可报名", "player_num": 4, "max_player_number": 16}}

        with patch.object(srv.SveClient, "_request_inner", autospec=True, side_effect=fake_request_inner), \
                patch.object(srv, "window_from_detail", return_value=_closed_window()):
            srv.enrich_active(client, items, cap=24, max_workers=2)

        by_id = {x["tournament_id"]: x for x in items}
        self.assertIsNone(by_id["bad-shape"]["player_num"])
        self.assertEqual(4, by_id["good"]["player_num"])

    def test_remote_lock_contention_returns_remote_busy_not_identity_conflict(self):
        srv = self.srv
        srv.app.testing = True
        with srv.app.test_client() as test_client:
            acquired = srv.REMOTE_LOCK.acquire(blocking=False)
            self.assertTrue(acquired)
            try:
                with patch.object(srv, "remote_enabled", return_value=True), \
                        patch.object(srv, "current_user", return_value=srv.UserContext("owner", "admin", None, True)):
                    resp = test_client.get("/api/state")
                    self.assertEqual(200, resp.status_code)
                    payload = resp.get_json()
                    self.assertFalse(payload["ok"])
                    self.assertEqual("remote_busy", payload["code"])
            finally:
                srv.REMOTE_LOCK.release()

    def test_remote_lock_contention_on_subscribe_and_unsubscribe_returns_remote_busy(self):
        srv = self.srv
        srv.app.testing = True
        with srv.app.test_client() as test_client:
            acquired = srv.REMOTE_LOCK.acquire(blocking=False)
            self.assertTrue(acquired)
            try:
                with patch.object(srv, "remote_enabled", return_value=True), \
                        patch.object(srv, "current_user", return_value=srv.UserContext("owner", "admin", None, True)), \
                        patch.object(srv, "request_account", return_value="10001"):
                    for route in ("/api/subscribe", "/api/unsubscribe"):
                        with self.subTest(route=route):
                            resp = test_client.post(route, json={"tournament_id": "ev-busy", "account_id": "10001"})
                            self.assertEqual(200, resp.status_code)
                            payload = resp.get_json()
                            self.assertFalse(payload["ok"])
                            self.assertEqual("remote_busy", payload["code"])
            finally:
                srv.REMOTE_LOCK.release()


if __name__ == "__main__":
    unittest.main()
