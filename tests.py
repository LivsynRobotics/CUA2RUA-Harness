import sys,unittest,socket,sqlite3,tempfile,json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).parent/'src'))
import route

class SimulationAssets(unittest.TestCase):
    def test_teaching_bundle_matches_practice(self):
        import zipfile
        data=Path(__file__).resolve().parent/'sim'/'data'
        with zipfile.ZipFile(data/'C2R-teaching.zip') as z:
            self.assertIsNone(z.testzip())
            folders={Path(name).parent for name in z.namelist() if name.endswith('/任务.txt')}
            self.assertEqual({f.name[:2] for f in folders},{f'{i:02}' for i in range(1,15)})
            self.assertEqual(len(folders),14)
            for folder in folders:
                for file in ['任务.txt','初态.jpg','终态.jpg','示教.mp4']:
                    self.assertGreater(z.getinfo(str(folder/file)).file_size,0)
                if folder.name.startswith('11 '):
                    self.assertEqual(z.read(str(folder/'示教.mp4')),(data/'key-practice-0.mp4').read_bytes())
        for episode in ['10','11','12','13','key-practice']:
            spec=json.loads((data/(episode+'-rgb.json')).read_text())
            self.assertGreater(spec['frames'],0)
            for index in range(len(spec['views'])):
                self.assertGreater((data/f'{episode}-{index}.mp4').stat().st_size,0)

class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.swap('ROOT',root)
        self.swap('PACE_DIR',root/'pace')
        pause=patch.object(route.time,'sleep')
        pause.start()
        self.addCleanup(pause.stop)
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

    def test_simulation_isolation(self):
        self.swap('network',lambda *args:None)
        self.swap('emit',lambda **kwargs:None)
        self.swap('gateway',lambda model:'checked')
        for control in (False,True):
            with patch.object(route,'stream') as stream:
                route.main(dict(op='simSend',text='task',shot='RGB',guide='controls',control=control,
                    history=[dict(role='user',text='desktop history')],teaching=dict(context='private context')))
                stream.assert_called_once()
                body,token=stream.call_args.args
                self.assertEqual(token,'checked')
                self.assertEqual('tools' in body,control)
                self.assertEqual('controls' in body['system'],control)
                self.assertIn('原始回放',body['system'])
                self.assertEqual('切换到仿真' in body['system'],control)
                self.assertNotRegex(body['system'],r'螺丝刀|无需下降|点赞|质检|接收人')
                self.assertNotIn('pose',body['system'])
                self.assertEqual(len(body['messages']),1)
                self.assertNotIn('private context',str(body))
                self.assertNotIn('desktop history',str(body))
                self.assertEqual(body['messages'][0]['content'][0]['source']['data'],'RGB')

    def test_demo_before_current_screen(self):
        import base64
        self.swap('network',lambda *args:None)
        self.swap('emit',lambda **kwargs:None)
        images=[base64.b64encode(bytes([255,216,i,255,217])).decode() for i in range(8)]
        demo=dict(start=images[0],end=images[1],video=images[2:])
        for control in (False,True):
            with patch.object(route,'stream') as stream:
                route.main(dict(op='simSend',text='move',shot='LIVE',guide='controls',control=control,demo=demo))
                body=stream.call_args.args[0]
                blocks=body['messages'][-1]['content']
                self.assertEqual([b['source']['data'] for b in blocks if b['type']=='image'],images+['LIVE'])
                if control:
                    self.assertIn('demo_summary',body['tools'][0]['input_schema']['required'])
                    self.assertNotIn('demo_summary',route.TOOL['input_schema']['properties'])
                self.assertIn('初态',blocks[0]['text'])
                self.assertIn('终态',blocks[2]['text'])
                self.assertIn('6/6',blocks[-5]['text'])
                self.assertIn('当前仿真',blocks[-3]['text'])
                self.assertEqual(blocks[-1]['text'],'move')
                self.assertEqual('tools' in body,control)
        for bad in [dict(video=images[:5]),dict(start="invalid"),dict(path="/tmp/private")]:
            with patch.object(route,'stream') as stream:
                route.main(dict(op='simSend',text='move',shot='LIVE',guide='controls',control=True,demo=bad))
                stream.assert_not_called()

    def test_probe_and_plain_text_omit_visual_data(self):
        self.swap('network',lambda *args:None)
        self.swap('emit',lambda **kwargs:None)
        for op in ('probe','simText'):
            with patch.object(route,'stream') as stream:
                route.main(dict(op=op,text='private task',shot='secret',control=True,demo={'start':'private jpg'},
                    history=[dict(role='user',text='past')],teaching=dict(context='lesson')))
                body,token=stream.call_args.args
                self.assertEqual(token,'local-test')
                self.assertNotIn('tools',body)
                self.assertEqual('private task' in str(body),op=='simText')
                self.assertEqual(len(body['messages']),1)
                self.assertEqual([c['type'] for c in body['messages'][0]['content']],['text'])
                self.assertNotIn('lesson',str(body))

    def test_overload_retries_pinned_provider(self):
        events=[]
        self.swap('emit',lambda **e:events.append(e))
        busy=route.TemporaryStatus(503,'CPU 过载')
        with patch.object(route.time,'sleep') as sleep,patch.object(route,'network') as check,patch.object(route,'stream',side_effect=[busy,busy,None]) as stream:
            route.deliver({'model':'same'},'local-test',route.DEFAULT)
            a,b=[x.args[0] for x in sleep.call_args_list]
            self.assertTrue(8<=a<=12 and 16<=b<=24)
            self.assertEqual(check.call_count,2)
            self.assertEqual([x.args[1] for x in stream.call_args_list],['local-test']*3)
            self.assertEqual([e['event'] for e in events],['retry','retrying']*2)
        with patch.object(route.time,'sleep'),patch.object(route,'network'),patch.object(route,'stream',side_effect=busy) as stream:
            with self.assertRaises(route.TemporaryStatus):route.deliver({},'local-test',route.DEFAULT)
            self.assertEqual(stream.call_count,3)
        (route.PACE_DIR/'hhdc.next').unlink()
        self.db.execute("update providers set name='other'")
        self.db.commit()
        with patch.object(route.time,'sleep'),patch.object(route,'network'),patch.object(route,'stream',side_effect=busy) as stream:
            with self.assertRaises(route.Blocked):route.deliver({},'local-test',route.DEFAULT)
            self.assertEqual(stream.call_count,1)

    def test_shared_pacing(self):
        self.swap('emit',lambda **kw:None)
        with route.gateway_slot() as f:
            with self.assertRaisesRegex(route.Blocked,'进行中'):
                route.deliver({},'local-test',route.DEFAULT)
            route.reserve(f,14)
        with patch.object(route.time,'sleep') as sleep,patch.object(route,'network'),patch.object(route,'stream') as send:
            route.deliver({},'local-test',route.DEFAULT)
            sleep.assert_called_once_with(14)
            send.assert_called_once()
        self.assertNotIn('local-test',(route.PACE_DIR/'hhdc.next').read_text())

    def test_server_retry_after(self):
        self.swap('emit',lambda **kw:None)
        self.assertEqual(route.retry_after('31'),31)
        with patch.object(route.time,'time',return_value=10):
            self.assertEqual(route.retry_after('Thu, 01 Jan 1970 00:00:40 GMT'),30)
        with patch.object(route.time,'sleep') as sleep,patch.object(route,'network'),patch.object(route,'stream',
                 side_effect=[route.TemporaryStatus(503,'CPU',32),route.TemporaryStatus(503,'CPU',75)]) as send:
            with self.assertRaises(route.TemporaryStatus):route.deliver({},'local-test',route.DEFAULT)
            sleep.assert_called_once_with(32)
            with self.assertRaises(route.CoolingDown):route.deliver({},'local-test',route.DEFAULT)
            self.assertEqual(send.call_count,2)

    def test_requires_user_node_before_gateway(self):
        with patch.object(route,'clash') as clash, patch.object(route,'gateway') as gateway, patch.object(route,'emit') as emit:
            route.main(dict(op='probe'))
            self.assertEqual(emit.call_args.kwargs['event'],'error')
            self.assertIn('节点名',emit.call_args.kwargs['text'])
            clash.assert_not_called()
            gateway.assert_not_called()

    def test_tool_stream_must_complete(self):
        action=dict(action='click',x=140,y=250,reason='打开面板')
        frames=[
            dict(type='content_block_start',index=1,content_block=dict(type='tool_use',name='desktop')),
            dict(type='content_block_delta',index=1,delta=dict(type='input_json_delta',partial_json=json.dumps(action))),
            dict(type='content_block_stop',index=1),
            dict(type='message_delta',delta=dict(stop_reason='tool_use')),
            dict(type='message_stop')]
        with patch.object(route.http,'HTTPConnection') as connection,patch.object(route,'emit') as emit:
            response=connection.return_value.getresponse.return_value
            response.status=200
            def run(events):
                response.__iter__.return_value=[b'data: '+json.dumps(e).encode() for e in events]
                route.stream(dict(tools=[route.TOOL]),'test')
            for bad in (frames[:-1], frames[:2]+frames[3:], frames[:3]+frames[-1:],
                        [frames[0],dict(frames[1],index=9),*frames[2:]],
                        frames[:3]+[dict(type='message_delta',delta=dict(stop_reason='max_tokens')),frames[-1]]):
                with self.assertRaises(route.Blocked): run(bad)
            emit.assert_not_called()
            run(frames)
            emit.assert_called_once_with(event='done',action=action)

    def test_no_replay_after_partial_stream(self):
        self.swap('emit',lambda **kw:None)
        with patch.object(route.time,'sleep'),patch.object(route,'network'):
            for e,sim,count in [(socket.timeout(),True,1),(route.NoHeaders(),False,1),
                                (route.NoHeaders(),True,2),(route.Blocked('unauthorized'),True,1)]:
                with patch.object(route,'stream',side_effect=e) as stream:
                    with self.assertRaises(type(e)):route.deliver({},'local-test',route.DEFAULT,sim)
                    self.assertEqual(stream.call_count,count)
        with patch.object(route.http,'HTTPConnection') as connection:
            response=connection.return_value.getresponse.return_value
            response.status=200
            response.__iter__.return_value=[b'data: {"type":"message_stop"}']
            with self.assertRaisesRegex(route.Blocked,'空响应'):route.stream({},'test')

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

    def test_gateway(self):
        self.assertEqual(route.gateway(route.DEFAULT['model']),'local-test')
        with self.assertRaises(route.Blocked): route.gateway('other')
        self.db.execute("update providers set name='official'")
        self.db.commit()
        with self.assertRaises(route.Blocked): route.gateway(route.DEFAULT['model'])

    def test_no_failover(self):
        self.db.execute("update proxy_config set auto_failover_enabled=1")
        self.db.commit()
        with self.assertRaises(route.Blocked): route.gateway(route.DEFAULT['model'])

    def test_wrong_listener(self):
        self.swap('command',lambda *a:'p10\nf1\nn127.0.0.1:15721' if 'lsof' in a[0] else '/tmp/unrelated')
        with self.assertRaises(route.Blocked): route.gateway(route.DEFAULT['model'])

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

    def test_teaching_separated_from_live_turns(self):
        teaching=dict(context='优先看俯视图',examples=[
            dict(input='对齐',output='右移',jpeg='example'),
            dict(input='停用',output='不发送',enabled=False),
            dict(input='抬高',output='上升')])
        req=dict(teaching=teaching,text='现在抓水瓶',control=True,shot='live',
                 history=[dict(role='user',text='旧问题'),dict(role='assistant',text='旧回答')])
        result=route.payload(req,'test')
        msgs=result['messages']
        self.assertEqual([m['role'] for m in msgs],['user','assistant']*3+['user'])
        self.assertIn('优先看俯视图',result['system'])
        self.assertNotIn('不发送',str(result))
        self.assertEqual(msgs[0]['content'][0],route.image('example'))
        self.assertIn('右移',msgs[1]['content'])
        self.assertEqual(msgs[4]['content'],'旧问题')
        self.assertEqual(msgs[-1]['content'],[route.image('live'),dict(type='text',text='现在抓水瓶')])
        self.assertEqual(result['tools'],[route.TOOL])
        self.assertEqual(result,route.payload(req,'test'))
        self.assertNotIn('tools',route.payload(dict(req,shot=None),'test'))
        self.assertNotIn('tools',route.payload(dict(req,control=False),'test'))

    def test_teaching_empty_or_context_only(self):
        req=dict(text='当前请求')
        base=route.payload(req,'test')
        for value in (None,[],{},dict(context='  ',examples=[None,dict(input='草稿',output='  ')])):
            self.assertEqual(base,route.payload(dict(req,teaching=value),'test'))
        context=route.payload(dict(req,teaching=dict(context='A页面')),'test')
        self.assertEqual(context['messages'],base['messages'])
        self.assertIn('A页面',context['system'])
        self.assertNotIn('tools',context)

    def test_codex_separate_route(self):
        with patch.object(route,'network') as net, patch.object(route,'gateway') as claude, \
                patch.object(route,'check_codex') as checked, patch.object(route,'codex_send') as send, \
                patch.object(route,'emit') as emit:
            route.main(dict(op='probe',config=dict(model=route.CODEX_MODEL)))
            net.assert_called_once()
            checked.assert_called_once()
            send.assert_called_once()
            self.assertNotIn('tools',send.call_args[0][0])
            checked.side_effect=route.Blocked('未登录')
            route.main(dict(op='probe',config=dict(model=route.CODEX_MODEL)))
            self.assertEqual(emit.call_args.kwargs['event'],'error')
            send.assert_called_once()
            claude.assert_not_called()

    def test_codex_rgb(self):
        body=route.payload(dict(text='click',shot='live',control=True),route.CODEX_MODEL)
        route.attach_demo(body,dict(start='/9j/2Q==',video=['/9j/2Q==']*6))
        prompt,images,schema=route.codex_input(body)
        self.assertEqual(images,['/9j/2Q==']*7+['live'])
        self.assertIn('demo_summary',schema['required'])
        self.assertNotIn('/9j/2Q==',prompt)
        action=dict(action='click',x=123,y=456,text='',reason='点击',demo_summary='取物')
        with patch.object(route,'emit') as emit:
            route.codex_result(action,schema)
            emit.assert_called_once_with(event='done',action=action)
            for other in [dict(action,x=1001),dict(action,action='shell'),dict(action,y=True)]:
                with self.assertRaises(route.Blocked):route.codex_result(other,schema)
            _,_,ask=route.codex_input(route.payload(dict(text='q',shot='live'),route.CODEX_MODEL))
            with self.assertRaises(route.Blocked):route.codex_result(action,ask)
            self.assertEqual(ask['properties']['action']['enum'],['answer'])

    def test_image_and_control(self):
        d=dict(text='你好',control=True)
        self.assertNotIn('tools',route.payload(d,'test'))
        schema=route.payload(dict(d,shot='image'),'test')['tools'][0]['input_schema']
        self.assertNotIn('confirm',schema['required'])
        self.assertNotIn('confirm',schema['properties'])
        self.assertNotIn('tools',route.payload(dict(d,shot='image',control=False),'test'))

if __name__=='__main__':unittest.main()
