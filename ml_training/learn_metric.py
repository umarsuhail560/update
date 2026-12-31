import numpy as np

def optimize(centered, matrix, labels, epochs, local=False):
    # Learn a projection with supervised contrastive loss. Only fit rows
    # participate in positive/negative pairs. Fold it into the mobile metric.
    rng = np.random.default_rng(27)
    w = np.linalg.cholesky(matrix)
    for epoch in range(epochs):
        for ids in np.array_split(rng.permutation(len(labels)),max(1,len(labels)//512)):
            x = centered[ids]
            a = x @ w
            norm = np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-8)
            z = a/norm
            same = (labels[ids,None]==labels[ids]).astype('f')
            np.fill_diagonal(same,0)
            scores = (16 if local else 8)*(z @ z.T)
            np.fill_diagonal(scores,-100)
            p = np.exp(scores)
            if local:
                same *= p
            gradient = p/p.sum(1,keepdims=True)-same/np.maximum(1e-12,same.sum(1,keepdims=True))
            dz = (gradient+gradient.T)@z
            w -= (120/len(ids)) * x.T @ ((dz-z*(z*dz).sum(1,keepdims=True))/norm)
    return w @ w.T

if __name__=='__main__':
    import category_kernel as kernel
    data=np.fromfile('.tools/category-training.bin',dtype='<f4').reshape(-1,258)
    data=data[data[:,257]==0]
    x=data[:,:256].copy()
    x/=np.linalg.norm(x,axis=1,keepdims=True)
    y=data[:,256].astype(int)
    valid=np.zeros(len(x),dtype=bool)
    valid[np.random.default_rng(42).permutation(len(x))[:4000]]=True
    images=np.rint(x*255/x.max(1,keepdims=True)).astype('u1')
    import sys
    for epochs in (0,1,3,6):
        def learned(images,labels,strength,local_epochs=0):
            mean,matrix=kernel.metric(images,labels,strength)
            return mean,optimize(images-mean,matrix,labels,epochs,local="--local" in sys.argv)
        p=kernel.evaluate(x,y,valid,images,np.arange(len(x)),13,metric_fn=learned)
        print(epochs, int((p.argmax(1)==y[valid]).sum()),flush=True)
