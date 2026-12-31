import numpy as np
from category_kernel import metric

data = np.fromfile('.tools/category-training.bin',dtype='<f4').reshape(-1,258)
data = data[data[:,257]==0]
rng = np.random.default_rng(42)
ids = rng.permutation(len(data))
x = data[ids,:256].copy()
x /= np.linalg.norm(x,axis=1,keepdims=True)
y = data[ids,256].astype(int)
split = 4000
train = x[split:]
mean, matrix = metric(train,y[split:])
def transform(x):
    z = (x-mean) @ np.linalg.cholesky(matrix)
    return z/np.linalg.norm(z,axis=1,keepdims=True)

z = transform(train)
q = transform(x[:split])
target = np.eye(13,dtype='f')[y[split:]]
def scores(a):
    return np.sum(a.argmax(1)==y[:split])
# Leave each training photo out of its own neighborhood.
neighbors=[]
density=[]
for i in range(0,len(z),256):
    m = z[i:i+256]@z.T
    m[np.arange(len(m)),i+np.arange(len(m))]=-1
    density.extend(np.max(m,axis=1))
    a = np.exp(24*(m-1)) @ target
    neighbors.append(a/a.sum(1,keepdims=True))
soft = np.vstack(neighbors)
for t in (20,24,28):
    weights = np.vstack([np.exp(t*(b@z.T-1)) for b in np.array_split(q,32)])
    print(t,'base',scores(weights@target),flush=True)
    for r in (.2,.5,.8):
        for discount in (0,2,5):
            new = (1-r)*target+r*soft
            factor = np.exp(-discount*np.array(density))
            print(r,discount,scores(weights@(new*factor[:,None])),flush=True)
    del weights
