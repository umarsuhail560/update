from pathlib import Path
import json, subprocess
import numpy as np

# Run from repo root. Reuse the catalog trainer's deduplication and split.
subprocess.run(['node','ml_training/fit_catalog.cjs','--export'],check=True)
data=np.fromfile('.tools/category-training.bin',dtype='<f4').reshape(-1,258)
x=data[:,:256].copy()
x/=np.linalg.norm(x,axis=1,keepdims=True)
y=data[:,256].astype(int)
test=data[:,257].astype(bool)
labels=json.loads(Path('src/ml/labelWeights.json').read_text(encoding='utf8'))['categories']
original_count=len(x)
codes=json.loads(Path('.tools/training-codes.json').read_text())
lookup={code:i for i,code in enumerate(codes)}
held_out={code for i,code in enumerate(codes) if test[i]}
augmented=[]
for line in Path('.tools/augmented.jsonl').read_text().splitlines():
    row=json.loads(line)
    code=row['barcode']
    if code in lookup and code not in held_out:
        augmented.extend((vector,y[lookup[code]]) for vector in row['vectors'])
if augmented:
    extra=np.array([v for v,_ in augmented],dtype='f')
    extra/=np.linalg.norm(extra,axis=1,keepdims=True)
    x=np.vstack((x,extra))
    y=np.concatenate((y,[i for _,i in augmented]))
    test=np.concatenate((test,np.zeros(len(extra),dtype=bool)))
target=np.eye(len(labels),dtype='f')[y]

def fit_member(ids,seed):
    rng=np.random.default_rng(seed)
    mean=x[ids].mean(0)
    z=(x-mean)*16
    w,b,v,c=[rng.normal(0,.08,(256,256)).astype('f'),np.zeros(256,'f'),
             rng.normal(0,.06,(256,len(labels))).astype('f'),np.zeros(len(labels),'f')]
    params=[w,b,v,c]
    m=[np.zeros_like(p) for p in params]
    s=[np.zeros_like(p) for p in params]
    step=0
    for epoch in range(36):
        order=rng.permutation(ids)
        for start in range(0,len(ids),256):
            i=order[start:start+256]
            a=z[i]
            h=np.maximum(a@w+b,0)
            mask=(rng.random(h.shape)<.65).astype('f')/.65
            out=(h*mask)@v+c
            p=np.exp(out-out.max(1,keepdims=True))
            d=(p/p.sum(1,keepdims=True)-target[i])/len(i)
            dh=(d@v.T)*mask*(h>0)
            step+=1
            for j,g in enumerate([a.T@dh,dh.sum(0),(h*mask).T@d,d.sum(0)]):
                m[j]=.9*m[j]+.1*g
                s[j]=.999*s[j]+.001*g*g
                params[j]-=(.0016 if epoch<27 else .0006)*m[j]/(1-.9**step)/(np.sqrt(s[j]/(1-.999**step))+1e-8)
    return w.T*16,b-mean@(w*16),v.T,c

def fit(ids):
    # Average logits using one concatenated hidden layer for mobile inference.
    members=[fit_member(ids,seed) for seed in (42,71,123)]
    w,b,v,c=zip(*members)
    return np.vstack(w),np.concatenate(b),np.hstack(v)/len(v),np.mean(c,axis=0)

w,b,v,c=fit(np.flatnonzero(~test))
out=np.maximum(x[test]@w.T+b,0)@v.T+c
p=np.exp(out-out.max(1,keepdims=True))
p/=p.sum(1,keepdims=True)
hits=p.argmax(1)==y[test]
report=dict(unique=original_count,augmented=len(augmented),test=len(hits),hits=int(hits.sum()),train=int((~test).sum()))
original=np.flatnonzero(test)<36423
report['original_test']=int(original.sum())
report['original_hits']=int(hits[original].sum())
report['new_test']=int((~original).sum())
report['new_hits']=int(hits[~original].sum())
report['per_category']={label:[int((y[test]==i).sum()),int(hits[y[test]==i].sum())] for i,label in enumerate(labels)}
for threshold in [.5,.6,.7,.8,.85,.9]:
    accept=p.max(1)>=threshold
    report[str(threshold)]=[int(accept.sum()),int(hits[accept].sum())]
print(report,flush=True)
report['training_config']=dict(members=3,width=256,epochs=36,dropout=.35)
report['selected_threshold']=0.7
if report['hits']<=3438 or report['test']!=7896: raise RuntimeError('Did not beat baseline on same split')
weights=fit(np.arange(len(x)))
model=dict(categories=labels,**{k:a.astype(float).round(6).tolist() for k,a in zip(['hidden','bias','output','offset'],weights)})
Path('src/ml/visualNetwork.json').write_text(json.dumps(model,separators=(',',':')))
Path('ml_training/network-evaluation.json').write_text(json.dumps(report,indent=2))
