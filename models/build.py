"""Makes the packed characters in src/game, one file per game. Needs Blender's Python module: pip install bpy==5.3.1.
`python models/build.py` makes all of them, `python models/build.py heist` only one."""
import importlib
import os
import sys
import time
from multiprocessing import get_context

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# The slowest first, so that nobody waits for them at the end.
MAKE = {
    'cast': {'ninja': ('ninja', 'runner'), 'body': ('samurai', 'body'), 'hand': ('hand', 'hand'), 'head': ('samurai', 'head'), **{f'guest{k}': ('people', 'person', k) for k in range(6)}},
    'heist': {'thief': ('thief', 'runner'), 'constable-body': ('constable', 'body'), 'constable-hand': ('constable', 'glove'), 'constable': ('constable', 'head')},
    'storm': {'stormer': ('stormer', 'runner'), 'rime-body': ('rime', 'body'), 'rime-hand': ('rime', 'fist'), 'rime': ('rime', 'head')},
}


def make(job):
    name, (module, function, *rest) = job
    start = time.time()
    figure = getattr(importlib.import_module(module), function)(*rest)
    figure.light()
    print(f'{name}: {time.time() - start:.1f} s', flush=True)
    return figure


if __name__ == '__main__':
    wanted = sys.argv[1:] or list(MAKE)
    jobs = [job for file in wanted for job in MAKE[file].items()]
    with get_context('spawn').Pool(4) as pool:
        figures = {f.name: f for f in pool.map(make, jobs, 1)}
    # Only now: Blender changes where Python looks for modules, and the workers would copy that.
    import kit
    for file in wanted:
        kit.save(os.path.join(HERE, '..', 'src', 'game', f'{file}.bin'), [figures[name] for name in MAKE[file]], {})
