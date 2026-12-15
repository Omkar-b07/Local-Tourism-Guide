"""Offline tests for the read-only AWS WhatsApp check, with fake services."""
from contextlib import ExitStack, redirect_stdout
from io import StringIO
from pathlib import Path
from types import SimpleNamespace as Obj
from unittest.mock import patch, Mock
import importlib.util
import json
import sys
import unittest
spec = importlib.util.spec_from_file_location('setup', Path(__file__).resolve().parents[1] / 'scripts/setup-whatsapp.py')
m = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {'boto3': Mock(), 'botocore': Mock(), 'botocore.exceptions': Obj(ClientError=RuntimeError)}):
    spec.loader.exec_module(m)
phone, sender, account, app = ('123456789', '919999999999', '456789012', '76543210')
settings = {'WA_TEST_SENDER': sender, 'WA_PHONE_NUMBER_ID': phone, 'WA_TEST_MODE': 'yes', 'WA_GRAPH_VERSION': 'v27.0', 'WA_VERIFY_TOKEN': 'v' * 48, 'WA_ACCESS_TOKEN': 't' * 64, 'WA_APP_SECRET': 'a' * 32}

class Checks(unittest.TestCase):

    def setUp(self):
        self.store = Mock()
        self.store.get_parameter.return_value = {'Parameter': {'Type': 'SecureString', 'Value': json.dumps({'whatsappTest': settings})}}
        self.cf = Mock()
        self.cf.describe_stack_resource.side_effect = lambda **kw: {'StackResourceDetail': {'PhysicalResourceId': kw['LogicalResourceId']}}
        self.logs = Mock()
        self.db = Mock()
        self.db.get_item.return_value = {}
        self.services = {'dynamodb': self.db, 'cloudformation': self.cf, 'logs': self.logs, 'ssm': self.store}
        m.boto3.client.side_effect = lambda service, region_name: self.services[service]
        self.run = {'events': [{'message': 'START RequestId: confidential-placeholder'}]}
        self.empty = {'events': []}
        self.logs.filter_log_events.side_effect = [self.empty, self.run]

    def check(self, expected, values=None, probe=True, graph=None):
        out = StringIO()
        out.isatty = lambda: True
        with ExitStack() as scope:
            scope.enter_context(redirect_stdout(out))
            scope.enter_context(patch.object(m.sys.stdin, 'isatty', return_value=True))
            scope.enter_context(patch.object(m.sys.stderr, 'isatty', return_value=True))
            scope.enter_context(patch.object(m.time, 'sleep'))
            scope.enter_context(patch.object(m, 'callback_host', return_value='callback.invalid'))
            scope.enter_context(patch.object(m, 'check_plan'))
            scope.enter_context(patch.object(m, 'probe', return_value=probe))
            scope.enter_context(patch.object(m.sys, 'argv', ['setup-whatsapp.py', '--check']))
            scope.enter_context(patch.object(m, 'getpass', side_effect=values or [sender, phone, '']))
            scope.enter_context(patch.object(m, 'graph_ids', side_effect=graph))
            scope.enter_context(patch('builtins.input', return_value=''))
            try:
                m.main()
            except SystemExit as e:
                print(e)
        self.assertIn('RESULT: ' + expected, out.getvalue())
        for val in (phone, sender, account, app, 'a' * 32, 'v' * 48, 't' * 64, 'confidential-placeholder'):
            self.assertNotIn(val, out.getvalue())
        self.assertEqual(self.store.get_parameter.call_count, 1)
        self.store.put_parameter.assert_not_called()
        self.db.put_item.assert_not_called()
        self.db.update_item.assert_not_called()

    def test_number_mismatch(self):
        self.check('SENDER_MISMATCH', ['15550100000'])

    def test_phone_mismatch(self):
        self.check('PHONE_ID_MISMATCH', [sender, account])

    def test_wrong_account(self):
        self.check('ACCOUNT_MISMATCH', [sender, phone, account], graph=[({app}, True)])

    def test_unsubscribed(self):
        self.check('NO_SUBSCRIBED_APP', [sender, phone, account], graph=[({phone}, True), (set(), True)])

    def test_other_app(self):
        self.check('APP_NOT_LISTED', [sender, phone, account, app], graph=[({phone}, True), ({phone}, True)])

    def test_incomplete_graph(self):
        self.check('NO_RUN_SEEN', [sender, phone, account, app], graph=[({app}, False), ({phone}, False)])

    def test_control_only(self):
        self.check('NO_RUN_SEEN', [sender, phone, account, app], graph=[({phone}, True), ({app}, True)])

    def test_shared_activity(self):
        self.logs.filter_log_events.side_effect = [self.run]
        self.check('AWS_ACTIVITY')

    def test_reply(self):
        self.db.get_item.side_effect = [{}, {'Item': {'expiresAt': {'N': '1846300123'}}}]
        self.check('REPLY_ACCEPTED')
        self.logs.filter_log_events.assert_not_called()

    def test_delayed(self):
        self.logs.filter_log_events.side_effect = [self.empty, self.empty]
        self.check('INCONCLUSIVE')

    def test_read_denied(self):
        self.logs.filter_log_events.side_effect = RuntimeError('sensitive')
        self.check('INCONCLUSIVE')

    def test_bad_callback(self):
        self.check('CALLBACK_FAILED', probe=False)

    def test_safe_meta_lookups(self):
        for payload in ({'id': app}, {'whatsapp_business_api_data': {'id': app}}):
            with patch.object(m, 'HTTPSConnection') as mock:
                response = mock.return_value.getresponse.return_value
                response.status = 200
                response.read.return_value = json.dumps({'data': [payload]}).encode()
                self.assertEqual(m.graph_ids(settings, account, 'subscribed_apps'), ({app}, True))
                mock.assert_called_once_with('graph.facebook.com', timeout=10)
                self.assertEqual(mock.return_value.request.call_args.args, ('GET', f'/v27.0/{account}/subscribed_apps'))
                mock.return_value.close.assert_called_once()

    def test_token_rejected(self):
        with patch.object(m, 'HTTPSConnection') as mock:
            response = mock.return_value.getresponse.return_value
            response.status = 401
            response.read.return_value = b'{"error":{"code":190,"message":"private data"}}'
            with self.assertRaisesRegex(SystemExit, 'TOKEN_REJECTED') as ctx:
                m.graph_ids(settings, account, 'phone_numbers')
            self.assertNotIn('private data', str(ctx.exception))
if __name__ == '__main__':
    unittest.main()
