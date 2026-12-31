"""Weighted nearest neighbors with a learned covariance transform.
The mobile scorer reuses the existing quantized barcode vectors. Extra
examples vote on categories only and cannot generate exact barcode matches.
"""
from pathlib import Path
import json
import struct
import numpy as np

def gallery(x, codes, original, augmented):
    root=Path('public/models')
    chunks=json.loads((root/'vector-index.json').read_text())['chunks']
    if codes != [code for chunk in chunks for code in chunk['codes']]:
        raise ValueError('Barcode index order mismatch. Rebuild index first.')
    base=np.concatenate([np.fromfile(root/c['file'],dtype='u1') for c in chunks]).reshape(original,256)
    new=x[original+augmented:]
    extra=np.rint(new*255/new.max(1,keepdims=True)).astype('u1')
    return np.vstack((base,extra)),np.r_[0:original,original+augmented:len(x)]

def metric(images, labels, strength=6, local_epochs=0):
    mean=images.mean(0)
    centered=images-mean
    covariance=centered.T@centered/len(images)
    eigen,basis=np.linalg.eigh(covariance)
    matrix=(basis*(eigen+.0008)**(-.5))@basis.T
    # Emphasize directions separating categories, learned only from fit rows.
    offsets=np.eye(int(labels.max())+1,dtype='f')[labels].T@centered
    axes=np.linalg.solve(covariance+.001*np.eye(images.shape[1]),offsets.T)
    axes/=np.maximum(np.linalg.norm(axes,axis=0),1e-12)
    matrix=(matrix+strength*axes@axes.T).astype('f')
    if local_epochs:
        from learn_metric import optimize
        matrix=optimize(centered,matrix,labels,local_epochs,local=True)
    return mean,matrix

def evaluate(x,y,test,images,indices,classes,strength=6,temperature=24,local_epochs=0,metric_fn=metric):
    mask=~test[indices]
    rows=indices[mask]
    mean,matrix=metric_fn(x[rows],y[rows],strength,local_epochs)
    normalized=images[mask].astype('f')
    normalized/=np.linalg.norm(normalized,axis=1,keepdims=True)
    normalized-=mean
    normalized/=np.sqrt(((normalized@matrix)*normalized).sum(1,keepdims=True))
    targets=np.eye(classes,dtype='f')[y[rows]]
    result=[]
    for batch in np.array_split(x[test],64):
        centered=batch-mean
        q=centered@matrix
        q/=np.sqrt((centered*q).sum(1,keepdims=True))
        votes=np.exp(temperature*(q@normalized.T-1))@targets
        result.append(votes/votes.sum(1,keepdims=True))
    return np.vstack(result)

def export(x,y,images,indices,codes,path,local_epochs=0):
    mean,matrix=metric(x[indices],y[indices],local_epochs=local_epochs)
    normalized=images.astype('f')
    norm=np.linalg.norm(normalized,axis=1)
    centered=normalized/norm[:,None]-mean
    scale=1/np.sqrt(((centered@matrix)*centered).sum(1))
    checksum=0
    for char in ''.join(codes):
        checksum=(checksum*31+ord(char))%2**32
    with open(path,'wb') as f:
        f.write(struct.pack('<4I',1,len(codes),len(images),checksum))
        for part in [mean,matrix,scale,scale/norm]:
            f.write(part.astype('<f4').tobytes())
        f.write(y[indices].astype('u1').tobytes())
        f.write(images[len(codes):].tobytes())
