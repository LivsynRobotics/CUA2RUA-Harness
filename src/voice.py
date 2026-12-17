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

def recognize(audio,rate):
    model=asr()
    stream=model.create_stream()
    stream.accept_waveform(int(rate),np.asarray(audio,dtype=np.float32))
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

def run(req):
    op=req.get('op','recognize')
    if op=='warm':
        asr()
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
