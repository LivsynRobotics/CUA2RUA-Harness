import sys,unittest,socket,sqlite3,tempfile,json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).parent/'src'))
import route

class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.swap('ROOT',root)
        (root/'live-state.json').write_text(json.dumps({'apps':{'claude-desktop':{'attached':True,'mode':'proxy','proxy_route':'abc'}}}))
        self.db=sqlite3.connect(root/'cc-switch.db')
        self.addCleanup(self.db.close)
        self.db.executescript("""
            create table providers(app_type,id,name,meta,in_failover_queue);
            create table settings(key,value);
            create table proxy_config(app_type,auto_failover_enabled);
            insert into settings values('claude_desktop_gateway_token','local-test');
            insert into proxy_config values('claude-desktop',0);
        """)
        meta=dict(apiFormat='anthropic',claudeDesktopMode='proxy',claudeDesktopModelRoutes={'claude-opus-5':{'model':'claude-opus-5-5'}})
        self.db.execute("insert into providers values('claude-desktop','abc','hhdc',?,0)",[json.dumps(meta)])
        self.db.commit()
        self.swap('command',lambda *a: 'p10\nf1\nn127.0.0.1:15721' if 'lsof' in a[0] else '/Applications/CC Switch.app/Contents/MacOS/cc-switch')

    def swap(self,attr,value):
        p=patch.object(route,attr,value)
        p.start()
        self.addCleanup(p.stop)

    def test_macos_route_results(self):
        with patch.object(route.subprocess,'run') as run:
            res=run.return_value
            res.returncode=0
            res.stdout='  interface: utun4'
            res.stderr=''
            self.assertEqual(route.route_interface('-inet','1.1.1.1'),'utun4')
            res.stdout=''
            for error in ['', 'permission denied', 'unrecognized route']:
                res.stderr=error
                with self.assertRaises(route.Blocked): route.route_interface('-inet6','default')
            res.stderr='route: writing to routing socket: not in table\n'
            self.assertIsNone(route.route_interface('-inet6','default'))

    def test_ipv4_only_and_network_changes(self):
        offline='IPv6 network interface information\nNo IPv6 states found\nREACH : flags 0x00000000 (Not Reachable)'
        with patch.object(route,'route_interface') as lookup,patch.object(route,'command') as nwi:
            nwi.return_value=offline
            lookup.side_effect=['utun4',None,None]
            self.assertEqual(route.verify_tun_routes('utun4'),'仅 IPv4')
            lookup.side_effect=['utun4','utun4']
            self.assertEqual(route.verify_tun_routes('utun4'),'双栈')
            for values in [['en0'],[None],['utun4','en0'],['utun4','utun6'],['utun4',None,'en0']]:
                lookup.side_effect=values
                with self.assertRaises(route.Blocked):route.verify_tun_routes('utun4')
            for status in ['',offline.replace('Not Reachable','Reachable'),offline.replace('No IPv6 states found','en0')]:
                lookup.side_effect=['utun4',None,None]
                nwi.return_value=status
                with self.assertRaises(route.Blocked):route.verify_tun_routes('utun4')

    def test_first_run_needs_explicit_node(self):
        info={}
        sample=dict(now='sample',tun=dict(enable=True,**{'auto-route':True}),mode='global',**{'mixed-port':7890})
        with patch.object(route,'clash',return_value=sample):
            with self.assertRaisesRegex(route.Blocked,'确认本机节点'):
                route.network(route.DEFAULT,info)
            self.assertEqual((info['active'],info['mixed']),('sample',7890))
            self.assertEqual(route.DEFAULT['node'],'')

    def test_clash_neo_rule_mode(self):
        info={}
        def fake_clash(path,client='verge'):
            self.assertEqual(client,'neo')
            if path=='/configs':
                return {'mixed-port':7897,'mode':'rule','tun':{'enable':False,'auto-route':True,'device':''}}
            if path=='/proxies':
                return {'proxies':{
                    'GLOBAL':{'type':'Selector','now':'DIRECT'},
                    '🤖AI服务':{'type':'Selector','now':'Proxy'},
                    'Proxy':{'type':'Selector','now':'[V2] US'},
                    '[V2] US':{'type':'Nexo','alive':True,'dialer-proxy':''},
                }}
            return {'type':'Nexo','alive':True,'dialer-proxy':''}
        with patch.object(route,'clash',side_effect=fake_clash), \
             patch.object(route.request,'getproxies_macosx_sysconf',return_value={'http':'http://127.0.0.1:7897','https':'http://127.0.0.1:7897'}):
            route.network({'clash':'neo','node':'[V2] US','port':7897},info)
            self.assertEqual(info['active'],'[V2] US')
            self.assertEqual(info['routing'],'系统代理')
            self.assertFalse(info['global'])
            self.assertFalse(info['tun'])

    def test_gateway(self):
        self.assertEqual(route.gateway('claude-opus-5-5'),'local-test')
        with self.assertRaises(route.Blocked): route.gateway('other')
        self.db.execute("update providers set name='official'")
        self.db.commit()
        with self.assertRaises(route.Blocked): route.gateway('claude-opus-5-5')

    def test_no_failover(self):
        self.db.execute("update proxy_config set auto_failover_enabled=1")
        self.db.commit()
        with self.assertRaises(route.Blocked): route.gateway('claude-opus-5-5')

    def test_wrong_listener(self):
        self.swap('command',lambda *a:'p10\nf1\nn127.0.0.1:15721' if 'lsof' in a[0] else '/tmp/unrelated')
        with self.assertRaises(route.Blocked): route.gateway('claude-opus-5-5')

    def test_guard(self):
        with socket.socket() as s:
            route.guard('socket.connect',(s,route.GATE))
            for addr in [('127.0.0.1',7897),('192.0.2.1',443)]:
                with self.assertRaises(route.Blocked):route.guard('socket.connect',(s,addr))

    def test_full_session(self):
        history=[dict(role=r,text=f'{i}-{r}') for i in range(1000) for r in ('user','assistant')]
        messages=route.payload(dict(text='继续',history=history,shot='frame'),'test')['messages']
        self.assertEqual(messages[:-1],[dict(role=m['role'],content=m['text']) for m in history])
        self.assertEqual(messages[-1]['content'][0],route.image('frame'))
        self.assertEqual(len(route.payload(dict(text='重启'),'test')['messages']),1)

    def test_size_errors(self):
        with patch.object(route.http,'HTTPConnection') as connection:
            response=connection.return_value.getresponse.return_value
            for status,body in [(400,b'{"error":{"message":"prompt is too long"}}'), (413,b''),
                                   (200,b'data: {"type":"error","error":{"type":"context_length_exceeded"}}'),
                                   (200,b'data: {"type":"message_delta","delta":{"stop_reason":"model_context_window_exceeded"}}')]:
                response.status=status
                response.read.return_value=body
                response.__iter__.return_value=[body]
                with self.assertRaisesRegex(route.ContextFull,'记录已保留'):
                    route.stream({},'test')
            response.status=401
            response.read.return_value=b'unauthorized'
            with self.assertRaisesRegex(route.Blocked,'401'):
                route.stream({},'test')

    def test_quiet_actions(self):
        req=dict(text='打开视频',control=True,shot='image')
        quiet=route.payload(req,'test')
        self.assertIn('安静执行模式',quiet['system'])
        self.assertIn('未完成',quiet['system'])
        self.assertNotIn('安静执行模式',route.payload(dict(req,control=False),'test')['system'])
        self.assertNotIn('安静执行模式',route.payload(dict(req,config={'quietActions':False}),'test')['system'])

    def test_image_and_control(self):
        d=dict(text='你好',control=True)
        self.assertNotIn('tools',route.payload(d,'test'))
        schema=route.payload(dict(d,shot='image'),'test')['tools'][0]['input_schema']
        self.assertNotIn('confirm',schema['required'])
        self.assertNotIn('confirm',schema['properties'])
        self.assertNotIn('tools',route.payload(dict(d,shot='image',control=False),'test'))

    def test_model_adapters(self):
        with tempfile.TemporaryDirectory() as folder:
            for model,provider in route.MODELS_BY_CLI.items():
                req=dict(text='目标',history=[dict(role='user',text='历史')],control=True)
                if provider=='DeepSeek':
                    req['screenText']=[dict(x=712,y=624,text='继续')]
                else:req['shot']='aW1n'
                args,data=route.invocation(provider,'fake',model,req,Path(folder))
                self.assertIn('历史',data)
                self.assertIn('目标',data)
                self.assertNotIn('历史',str(args))
                if provider=='DeepSeek':
                    self.assertIn('712',data)
                    cfg=json.loads((Path(folder)/'profile.yml').read_text())
                    self.assertEqual(cfg[0]['config']['model'],model)
                elif provider=='Codex':
                    self.assertIn('--image',args)
                    self.assertIn('openai_base_url="http://127.0.0.1:15721/v1"',args)
                else:
                    self.assertIn('@screen.jpg',json.loads(data)['message']['content'])
                    self.assertIn('--sandbox',args)

    def test_tool_parse(self):
        event=dict(action='click',x=0,y=999,reason='下一页')
        data=json.dumps(event)
        self.assertEqual(route.parse_answer(data,True),('',event))
        self.assertEqual(route.parse_answer(data,False),(data,None))
        for bad in [dict(x=-10),dict(y=True),dict(action='shell'),dict(action='key',text='command')]:
            with self.assertRaises(route.Blocked):route.parse_answer(json.dumps({**event,**bad}),True)

    def test_no_fallback(self):
        with patch.object(route,'network'),patch.object(route,'gateway') as gateway,patch.object(route,'agent_stream') as agent,patch.object(route,'emit') as emit:
            route.main(dict(op='send',config=dict(model='other'),text='hello'))
            self.assertEqual(emit.call_args.kwargs['event'],'error')
            gateway.assert_not_called()
            agent.assert_not_called()

    def test_openai_payload_and_stream(self):
        req=dict(text='点一下按钮',history=[dict(role='user',text='前文')],shot='aW1n',control=True)
        body=route.openai_payload(req,'Qwen4-Max')
        self.assertEqual(body['model'],'Qwen4-Max')
        self.assertEqual(body['messages'][0]['role'],'system')
        self.assertEqual(body['messages'][-1]['content'][0]['type'],'image_url')
        self.assertEqual(body['tools'][0]['function']['name'],'desktop')
        events=[]
        chunks=[
            b'data: {"choices":[{"delta":{"reasoning_content":"think","content":""}}]}\n',
            b'data: {"choices":[{"delta":{"content":"123"}}]}\n',
            b'data: [DONE]\n',
        ]
        with patch.object(route.socket,'getaddrinfo',return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,'',('203.0.113.1',443))]), \
             patch.object(route.http,'HTTPSConnection') as conn, \
             patch.object(route,'emit',side_effect=lambda **kw:events.append(kw)):
            resp=conn.return_value.getresponse.return_value
            resp.status=200
            resp.__iter__.return_value=chunks
            route.openai_stream(body,route.parse.urlparse('https://api.example.com'),'sk-test')
        self.assertEqual(events,[dict(event='delta',text='123'),dict(event='done',action=None)])
        # Verify /v1 path normalization (no duplicate /v1/v1)
        self.assertEqual(route.openai_chat_path(route.parse.urlparse('https://api.example.com')),'/v1/chat/completions')
        self.assertEqual(route.openai_chat_path(route.parse.urlparse('https://api.example.com/v1')),'/v1/chat/completions')
        self.assertEqual(route.openai_chat_path(route.parse.urlparse('https://api.example.com/v1/')),'/v1/chat/completions')
        self.assertEqual(route.openai_chat_path(route.parse.urlparse('https://api.example.com/v1/chat/completions')),'/v1/chat/completions')
        # Truncated stream with partial tool call must raise Blocked, not emit done
        route._OPENAI_POOL.clear()
        truncated=[b'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"desktop","arguments":"{\\"action\\":\\"click\\",\\"x\\":1,\\"y\\":2,\\"reason\\":\\"ok\\"}"}}]}}]}\n']
        with patch.object(route.socket,'getaddrinfo',return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,'',('203.0.113.1',443))]), \
             patch.object(route.http,'HTTPSConnection') as conn:
            resp=conn.return_value.getresponse.return_value
            resp.status=200
            resp.__iter__.return_value=truncated
            with self.assertRaisesRegex(route.Blocked,'提前结束'):
                route.openai_stream(body,route.parse.urlparse('https://api.example.com/v1'),'sk-test')
        # Qwen API must still run network() check
        with patch.object(route,'network',side_effect=route.Blocked('未锁定节点')), \
             patch.object(route,'openai_stream') as oai, \
             patch.object(route,'emit') as emit:
            route.main(dict(op='send',config=dict(model='Qwen4-Max'),text='hi'))
            self.assertEqual(emit.call_args.kwargs['event'],'error')
            oai.assert_not_called()

if __name__=='__main__':unittest.main()
