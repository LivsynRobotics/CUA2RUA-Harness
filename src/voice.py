"""Local SenseVoice and MeloTTS workers. Audio travels only through pipes."""
import base64,io,json,sys,wave,re
from pathlib import Path
def deny(event,args):
    if event in ('socket.connect','socket.getaddrinfo'): raise PermissionError()
sys.addaudithook(deny)
import numpy as np
import sherpa_onnx as sherpa
root=Path.home()/'Library/Application Support/LivsynMulti'
recognizer=None
speaker=None
vad_detector=None
vad_env=0.01
vad_gen=-1

def asr():
    global recognizer
    if recognizer is None:
        d=root/'asr'
        recognizer=sherpa.OfflineRecognizer.from_sense_voice(
            model=str(d/'model.int8.onnx'),tokens=str(d/'tokens.txt'),
            num_threads=4,use_itn=True,language='zh')
    return recognizer

def tts():
    global speaker
    if speaker is None:
        d=root/'tts'
        vits=sherpa.OfflineTtsVitsModelConfig(model=str(d/'model.onnx'),
            tokens=str(d/'tokens.txt'),lexicon=str(d/'lexicon.txt'),dict_dir=str(d/'dict'))
        settings=sherpa.OfflineTtsModelConfig(vits=vits,num_threads=4,debug=False)
        rules=','.join(str(d/(name+'.fst')) for name in ('phone','date','number','new_heteronym'))
        speaker=sherpa.OfflineTts(sherpa.OfflineTtsConfig(model=settings,rule_fsts=rules))
    return speaker

def enhance_audio(audio,rate):
    x=np.asarray(audio,dtype=np.float32)
    if x.size==0:return x
    x=x-float(np.mean(x))
    # Auto-gain normalize quiet speech so SenseVoice int8 sees crisp signal levels.
    peak=float(np.max(np.abs(x)))
    if peak>1e-4:
        gain=min(15.0,0.75/peak)
        if gain>1.0:x=np.clip(x*gain,-1.0,1.0)
    # Pad 120ms silence on both ends for clean short-command recognition.
    pad=np.zeros(int(int(rate)*0.12),dtype=np.float32)
    return np.concatenate((pad,x,pad))

def recognize(audio,rate):
    model=asr()
    stream=model.create_stream()
    stream.accept_waveform(int(rate),enhance_audio(audio,rate))
    model.decode_stream(stream)
    return stream.result.text.strip()

def synthesize(text):
    text=re.sub(r'https?://[^\s，。]+','链接',text)
    text=re.sub(r'(?i)qq','Q Q',text)
    data=tts().generate(text,sid=0,speed=1.12)
    samples=np.asarray(data.samples)
    if not samples.size:raise ValueError()
    buf=io.BytesIO()
    with wave.open(buf,'wb') as w:
        w.setparams((1,2,data.sample_rate,0,'NONE','NONE'))
        w.writeframes((np.clip(samples,-1,1)*32767).astype('<i2').tobytes())
    return buf.getvalue()

def get_vad():
    global vad_detector
    if vad_detector is None:
        cfg=sherpa.VadModelConfig(
            silero_vad=sherpa.SileroVadModelConfig(
                model=str(root/'asr/silero_vad.onnx'),
                threshold=0.25,
                min_silence_duration=0.25,
                min_speech_duration=0.08,
                window_size=512,
            ),
            sample_rate=16000,
            num_threads=1,
            debug=False,
        )
        vad_detector=sherpa.VoiceActivityDetector(cfg,buffer_size_in_seconds=30)
    return vad_detector

def run(req):
    global vad_env,vad_gen
    op=req.get('op','recognize')
    if op=='warm':
        asr()
        get_vad()
    elif op=='warm_tts':
        tts()
    elif op=='reset_vad':
        get_vad().reset()
        vad_env=0.01
        vad_gen=req.get('id',-1)
    elif op=='feed':
        v=get_vad()
        gid=req.get('id',-1)
        if gid!=vad_gen:
            v.reset()
            vad_env=0.01
            vad_gen=gid
        chunk=np.frombuffer(base64.b64decode(req['audio']),dtype='<f4')
        if chunk.size:
            pk=float(np.max(np.abs(chunk)))
            if pk>1e-4:
                vad_env=max(pk,vad_env*0.96)
            gain=min(40.0,0.5/max(vad_env,0.002))
            v.accept_waveform(np.clip(chunk*gain,-1.0,1.0))
        if not v.empty():
            segs=[]
            while not v.empty():
                segs.append(np.asarray(v.front.samples,dtype=np.float32))
                v.pop()
            v.reset()
            vad_env=0.01
            audio=np.concatenate(segs) if len(segs)>1 else segs[0]
            return dict(event='transcript',text=recognize(audio,16000),id=gid,auto=True)
    elif op=='speak':
        wav=synthesize(req['text'])
        return dict(event='wav',data=base64.b64encode(wav).decode(),id=req['id'])
    else:
        audio=np.frombuffer(base64.b64decode(req['audio']),dtype='<f4')
        return dict(event='transcript',text=recognize(audio,req['rate']),id=req['id'])

if __name__=='__main__':
    for line in sys.stdin:
        try:
            req=json.loads(line)
            result=run(req)
            if result:print(json.dumps(result),flush=True)
        except Exception:
            print(json.dumps(dict(event='voiceError',text='本地语音处理失败，请检查模型')),flush=True)
