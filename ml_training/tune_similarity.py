"""Select similarity weighting using a subset of catalog training photos."""
import numpy as np
import category_kernel as kernel

def main():
    data = np.fromfile('.tools/category-training.bin', dtype='<f4').reshape(-1, 258)
    data = data[data[:, 257] == 0]
    x = data[:, :256].copy()
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    labels = data[:, 256].astype(int)
    valid = np.zeros(len(x), dtype=bool)
    valid[np.random.default_rng(42).permutation(len(x))[:4000]] = True
    images = np.rint(x * 255 / x.max(1, keepdims=True)).astype('u1')
    for weight in (0, 6, 15, 35, 65, 100, 150):
        probabilities = kernel.evaluate(x, labels, valid, images, np.arange(len(x)),
                                        int(labels.max()) + 1, strength=weight)
        correct = probabilities.argmax(1) == labels[valid]
        print(weight, int(correct.sum()), len(correct), flush=True)

if __name__ == '__main__':
    main()
