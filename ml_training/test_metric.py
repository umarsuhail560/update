import unittest
import numpy as np
import category_kernel as kernel


class ProjectionTest(unittest.TestCase):
    def test_benchmark_labels_do_not_change_scores(self):
        rng = np.random.default_rng(11)
        x = rng.random((200, 16), dtype=np.float32)
        x /= np.linalg.norm(x, axis=1, keepdims=True)
        y = np.arange(len(x)) % 3
        test = np.arange(len(x)) < 64
        images = np.rint(x * 255).astype('u1')

        def predict():
            return kernel.evaluate(x, y, test, images, np.arange(len(x)), 3, local_epochs=3)

        before = predict()
        self.assertTrue(np.isfinite(before).all())
        np.testing.assert_allclose(before.sum(1), 1, atol=1e-6)
        y[test] = (y[test] + 1) % 3
        images[test] = 0
        np.testing.assert_allclose(before, predict(), atol=1e-6)


if __name__ == '__main__':
    unittest.main()
