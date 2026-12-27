"""Makes src/game/cast.bin. Needs Blender's Python module: pip install bpy==5.3.1, then `python models/build.py`."""
import importlib
import os
import sys
import time
from multiprocessing import get_context

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# The slowest first, so that nobody waits for them at the end.
MAKE = {'ninja': ('ninja', 'runner'), 'body': ('samurai', 'body'), 'hand': ('hand', 'hand'), 'head': ('samurai', 'head'), **{f'guest{k}': ('people', 'person', k) for k in range(6)}}


def make(name):
    start = time.time()
    module, function, *rest = MAKE[name]
    figure = getattr(importlib.import_module(module), function)(*rest)
    figure.light()
    print(f'{name}: {time.time() - start:.1f} s', flush=True)
    return figure


if __name__ == '__main__':
    with get_context('spawn').Pool(4) as pool:
        figures = pool.map(make, MAKE, 1)
    # Only now: Blender changes where Python looks for modules, and the workers would copy that.
    import kit
    kit.save(os.path.join(HERE, '..', 'src', 'game', 'cast.bin'), figures, {})
