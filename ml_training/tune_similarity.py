"""Select similarity weighting using a subset of catalog training photos."""
import sys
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
    if '--temperature' in sys.argv:
        # Keep the catalog benchmark out of model selection.
        settings = [(6, t) for t in (10, 14, 18, 21, 24, 28, 32, 40)]
    else:
        settings = [(w, 24) for w in (0, 6, 15, 35, 65, 100, 150)]
    for weight, temperature in settings:
        probabilities = kernel.evaluate(x, labels, valid, images, np.arange(len(x)),
                                        int(labels.max()) + 1, strength=weight, temperature=temperature)
        correct = probabilities.argmax(1) == labels[valid]
        print(weight, temperature, int(correct.sum()), len(correct), flush=True)

if __name__ == '__main__':
    main()
