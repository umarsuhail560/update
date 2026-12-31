from pathlib import Path
import hashlib, json, subprocess, sys
import numpy as np
import category_kernel as kernel

# Run from repo root. Reuse the catalog trainer's deduplication and split.
local_epochs = 3 if '--local' in sys.argv else 0
review = '--review' in sys.argv
subprocess.run(['node','ml_training/fit_catalog.cjs','--export']+(['--review'] if review else []),check=True)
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
if len({code.zfill(14) for code in codes}) != len(codes):
    raise ValueError('Repeated product barcode in the catalog split')
if int(test.sum()) != 7896:
    raise ValueError('Benchmark split changed')
hybrid="--hybrid" in sys.argv
photos_only='--photos-only' in sys.argv
augmented=[]
for line in (Path('.tools/augmented.jsonl').read_text().splitlines()+([] if photos_only else Path('.tools/angles.jsonl').read_text().splitlines())):
    row=json.loads(line)
    code=row['barcode']
    if code in lookup and code not in held_out:
        augmented.extend((vector,y[lookup[code]]) for vector in row['vectors'])
import re
base_augmented=len(augmented)
seen_codes={code.zfill(14) for code in codes}
seen_vectors={row[:256].tobytes() for row in data}
source = Path('.tools/extra-packages.jsonl').read_bytes()
for line in source.decode('utf8').splitlines():
    row=json.loads(line)
    row['code'] = row['code'].zfill(14)
    if row['code'] in seen_codes or re.search(r'mix\b|electrolytes|shake|powder with|whey|quiche|tortelloni|cheese twists|digestive.*chocolate|sandwich|protein smoothie|dressing|\bsoup\b|roasted peanuts|flavoured|flavored|chocolate brownie|chocolate cake|pizza|squash|seasoned|sea salt|breading',row['title'],re.I):
        continue
    if row.get('country') in ('FR','DE') and re.search(r'ready2heat|poulet|h\u00e4hnchen|plat pr\u00e9par\u00e9|girasoli|solmon|soupe|suppe|arome|aroma|salade|salat|geschmack|sandwich|saucisse|wurst',row['title'],re.I):
        continue
    vector=np.array(row['vector'],dtype='f')
    key=(vector/4096).tobytes()
    if key in seen_vectors or len(vector)!=256 or not np.isfinite(vector).all() or np.linalg.norm(vector)<4000:
        continue
    seen_vectors.add(key)
    seen_codes.add(row['code'])
    augmented.append((vector,labels.index(row['label'])))
extra_photos=len(augmented)-base_augmented
unique=original_count+extra_photos
train_unique=unique-int(test.sum())
if train_unique*4 < unique*3:
    raise RuntimeError('Fewer than 75% of distinct photos allocated to training')
print('New photos',extra_photos,'augmented',base_augmented,flush=True)
if augmented:
    extra=np.array([v for v,_ in augmented],dtype='f')
    extra/=np.linalg.norm(extra,axis=1,keepdims=True)
    x=np.vstack((x,extra))
    y=np.concatenate((y,[i for _,i in augmented]))
    test=np.concatenate((test,np.zeros(len(extra),dtype=bool)))
target=np.eye(len(labels),dtype='f')[y]

def fit_member(ids,seed):
    print('Training member', seed, 'on', len(ids), 'examples', flush=True)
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
if hybrid:
    images,indices=kernel.gallery(x,codes,original_count,base_augmented)
    votes=kernel.evaluate(x,y,test,images,indices,len(labels),local_epochs=local_epochs)
    neural_hits=int((p.argmax(1)==y[test]).sum())
    neighbor_hits=int((votes.argmax(1)==y[test]).sum())
    p=.3*p+.7*votes
hits=p.argmax(1)==y[test]
report=dict(unique=unique,train_unique=train_unique,refit_unique=unique,extra_photos=extra_photos,augmented=base_augmented,test=len(hits),hits=int(hits.sum()),train=int((~test).sum()))
original=np.flatnonzero(test)<36423
report['original_test']=int(original.sum())
report['original_hits']=int(hits[original].sum())
report['new_test']=int((~original).sum())
report['new_hits']=int(hits[~original].sum())
report['per_category']={label:[int((y[test]==i).sum()),int(hits[y[test]==i].sum())] for i,label in enumerate(labels)}
for threshold in [.5,.6,.65,.7,.8,.85,.9]:
    accept=p.max(1)>=threshold
    report[str(threshold)]=[int(accept.sum()),int(hits[accept].sum())]
if review:
    report['reviewed_labels']=len(json.loads(Path('.tools/review.json').read_text(encoding='utf8')))
report['extra_cache_sha256'] = hashlib.sha256(source).hexdigest()
report['benchmark_codes_sha256'] = hashlib.sha256('\n'.join(sorted(held_out)).encode()).hexdigest()
report['top1_accuracy'] = float(hits.mean())
report['top3_accuracy'] = float(np.any(np.argsort(-p, axis=1)[:, :3] == y[test,None], axis=1).mean())
report['macro_recall'] = float(np.mean([correct/n for n,correct in report['per_category'].values() if n]))
print(report,flush=True)
report['training_config']=dict(members=3,width=256,epochs=36,dropout=.35)
report['selected_threshold']=0.65 if hybrid else 0.7
if hybrid:
    report.update(local_epochs=local_epochs,metric_strength=6,neural_hits=neural_hits,neighbor_hits=neighbor_hits,neighbor_weight=.7)
    baseline = json.loads(Path('ml_training/network-evaluation.json').read_text())
    if baseline.get('benchmark_codes_sha256',report['benchmark_codes_sha256']) != report['benchmark_codes_sha256']:
        raise ValueError('Benchmark barcodes changed')
    if report['test'] != baseline['test'] or report['hits'] <= baseline['hits']:
        report['refit_unique'] = 0
        Path('.tools/hybrid-report.json').write_text(json.dumps(report,indent=2))
        print('No top-1 gain. Keeping the shipped model.', flush=True)
        sys.exit(0)
    Path('.tools/hybrid-report.json').write_text(json.dumps(report,indent=2))
    kernel.export(x,y,images,indices,codes,'.tools/category-kernel.bin',local_epochs=local_epochs)
weights=fit(np.arange(len(x)))
model=dict(categories=labels,**{k:a.astype(float).round(6).tolist() for k,a in zip(['hidden','bias','output','offset'],weights)})
Path('.tools/hybrid-network.json' if hybrid else '.tools/photo-network.json' if photos_only else '.tools/more-network.json').write_text(json.dumps(model,separators=(',',':')))
Path('ml_training/hybrid-evaluation.json' if hybrid else 'ml_training/photo-evaluation.json' if photos_only else 'ml_training/expanded-evaluation.json').write_text(json.dumps(report,indent=2))
