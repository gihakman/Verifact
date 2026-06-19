"""
Direct-test support.

In direct mode the GenLayer test harness returns an empty screenshot
(`image: b""`) for `gl.nondet.web.render(mode='screenshot')`, which the SDK
hands to `PIL.Image.open`. Real screenshots only exist on a live network, so
here we let PIL fall back to a 1x1 placeholder when it receives the empty mock
bytes. This is test-infrastructure only — it does not touch contract code, and
the real screenshot path is covered by integration tests on Bradbury.
"""

import io
import PIL.Image as _PILImage

_orig_open = _PILImage.open


def _tolerant_open(fp, *args, **kwargs):
    try:
        return _orig_open(fp, *args, **kwargs)
    except Exception:
        # Empty/placeholder mock bytes -> return a deterministic 1x1 image.
        return _PILImage.new("RGB", (1, 1))


_PILImage.open = _tolerant_open
