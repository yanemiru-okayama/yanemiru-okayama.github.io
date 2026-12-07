# index.html の計算部分をそのまま取り出して、Edge Function（server/quote/index.ts）を作る。
# 計算式を直したら、このスクリプトを実行して、できた index.ts を Supabase の Edge Function「quote」にデプロイし直すこと。
# 使い方：リポジトリの一番上で  python3 server/build.py
import re,json
s=open('index.html',encoding='utf-8').read().split('\n')
def line(prefix):
    m=[l for l in s if l.startswith(prefix)];assert len(m)==1,(prefix,len(m));return m[0]
def block(start):
    i=[k for k,l in enumerate(s) if l.startswith(start)];assert len(i)==1,(start,len(i));j=i[0]
    depth=0;out=[]
    while True:
        l=s[j];out.append(l);depth+=l.count('{')-l.count('}');j+=1
        if depth<=0:break
    return '\n'.join(out)
consts='\n'.join([line('const DEF='),line('const REG_DEF=')])
body='\n'.join([line('const CITIES='),line('const cityOf='),line('const EXN='),line('const wpMethod='),line('const WP='),line('const GR='),line('const effWall='),
  block('function ringStats('),block('function polyArea('),block('function geom('),block('function compute('),line('const RT=')])
doms=sorted(set(re.findall(r"\$\('(#[A-Za-z0-9]+)'\)",body))|{'#qAge'})
ts=open('server/quote/handler.ts',encoding='utf-8').read()
out=ts.replace('/*__CONSTS__*/',consts).replace('/*__CALC__*/',body).replace('/*__DOMS__*/',json.dumps(doms))
open('server/quote/index.ts','w',encoding='utf-8').write(out)
print('doms',doms,len(out))
