# Draws what glNote.ts noted down on the software card (Mesa) and lays the pictures out on one sheet: draw.py <sheet.png> <notes>[=<row name>] ...
import os, re, sys, json
os.environ['PYOPENGL_PLATFORM'] = 'egl'
try:
    import numpy as np
    from PIL import Image, ImageDraw
    import OpenGL
    OpenGL.ERROR_CHECKING = False
    from OpenGL import EGL
    from OpenGL import GL
    from ctypes import c_int, pointer
    show = EGL.eglGetPlatformDisplayEXT(0x31DD, None, None) if EGL.eglGetPlatformDisplayEXT else EGL.eglGetDisplay(EGL.EGL_DEFAULT_DISPLAY)
    if not EGL.eglInitialize(show, pointer(c_int()), pointer(c_int())): raise OSError('no software card')
    EGL.eglBindAPI(EGL.EGL_OPENGL_ES_API)
    card = EGL.eglCreateContext(show, EGL.EGLConfig(), EGL.EGL_NO_CONTEXT, (c_int * 5)(0x3098, 3, 0x30FB, 0, 0x3038))
    if not card or not EGL.eglMakeCurrent(show, EGL.EGL_NO_SURFACE, EGL.EGL_NO_SURFACE, card): raise OSError('the software card did not start')
except Exception as e:
    sys.exit(f'NOKIT {type(e).__name__}: {e}')
if '--ready' in sys.argv: sys.exit()

KINDS = {'Float32Array': 'f4', 'Uint8Array': 'u1', 'Int32Array': 'i4', 'Uint16Array': 'u2', 'Uint32Array': 'u4', 'Int16Array': 'i2', 'Uint8ClampedArray': 'u1', 'Int8Array': 'i1'}
MAKE = {'createShader': 0, 'createProgram': 0, 'createVertexArray': 'glGenVertexArrays', 'createTexture': 'glGenTextures', 'createBuffer': 'glGenBuffers', 'createFramebuffer': 'glGenFramebuffers', 'createRenderbuffer': 'glGenRenderbuffers', 'createSampler': 'glGenSamplers', 'createTransformFeedback': 'glGenTransformFeedbacks'}
DROP = {'getExtension', 'createQuery', 'deleteQuery', 'beginQuery', 'endQuery', 'deleteSync', 'hint', 'deleteShader', 'detachShader', 'validateProgram'}
# The page's own bookkeeping, not the card's: flip on upload, premultiply, colour conversion.
PAGE_ONLY = {0x9240, 0x9241, 0x9243}


FINE = ''.join(f'precision highp {t};' for t in 'float int sampler2D sampler3D samplerCube sampler2DShadow sampler2DArray isampler2D isampler3D isampler2DArray usampler2D usampler3D usampler2DArray'.split())


def agreed(text):
    """Everything at full precision: Mesa wants both halves of a program to agree on it, browsers don't mind."""
    head, rest = re.match(r'(.*\n(?:#extension.*\n)*)([\s\S]*)', text).groups()
    rest = re.sub(r'\bprecision (highp|mediump|lowp) \w+;', '', re.sub(r'\buniform (highp|mediump|lowp) ', 'uniform ', rest))
    return f'{head}{FINE}\n{rest}'


def play(notes):
    """Runs one set of notes; answers [(label, picture)]."""
    data = np.memmap(notes + '.bin', 'u1', 'r')
    made, shots, bad = {}, [], {}
    W = H = screen = 0
    view, whole = (0, 0), True

    def dec(v):
        if v is None: return 0
        if isinstance(v, dict):
            if 'h' in v: return made.get(v['h'], 0)
            return np.frombuffer(data[v['b']:v['b'] + v['n']].tobytes(), KINDS[v['t']])
        return v

    def done(what, ok, log):
        if not ok: sys.exit(f'{what} did not build:\n{(log.decode() if isinstance(log, bytes) else log)[:1500]}')

    fns = {}
    for line in open(notes + '.jsonl'):
        n, h, *a = json.loads(line)
        if n[0] == '#':
            if n == '#size':
                W, H = a
                screen = int(GL.glGenFramebuffers(1))
                t = GL.glGenTextures(1)
                GL.glBindTexture(GL.GL_TEXTURE_2D, t)
                GL.glTexImage2D(GL.GL_TEXTURE_2D, 0, GL.GL_RGBA8, W, H, 0, GL.GL_RGBA, GL.GL_UNSIGNED_BYTE, None)
                GL.glBindFramebuffer(GL.GL_FRAMEBUFFER, screen)
                GL.glFramebufferTexture2D(GL.GL_FRAMEBUFFER, GL.GL_COLOR_ATTACHMENT0, GL.GL_TEXTURE_2D, t, 0)
            elif n == '#shot':
                GL.glBindFramebuffer(GL.GL_READ_FRAMEBUFFER, screen)
                px = GL.glReadPixels(0, 0, W, H, GL.GL_RGBA, GL.GL_UNSIGNED_BYTE)
                shots.append((a[0], Image.frombytes('RGBA', (W, H), bytes(px)).convert('RGB').transpose(Image.Transpose.FLIP_TOP_BOTTOM)))
            else: whole = n == '#whole'
            continue
        if n in DROP or (n == 'pixelStorei' and a[0] in PAGE_ONLY): continue
        if n == 'viewport': view = (a[2], a[3])
        # A frame on the way to a picture: what fills the view itself would be painted over anyway.
        if not whole and n.startswith('draw') and n != 'drawBuffers' and view == (W, H): continue
        raw, a = a, [dec(x) for x in a]
        try:
            if n in MAKE:
                made[h] = GL.glCreateShader(a[0]) if n == 'createShader' else GL.glCreateProgram() if n == 'createProgram' else int(getattr(GL, MAKE[n])(1))
            elif n == 'getUniformLocation' or n == 'getAttribLocation' or n == 'getUniformBlockIndex': made[h] = getattr(GL, 'gl' + n[0].upper() + n[1:])(a[0], a[1])
            elif n == 'shaderSource': GL.glShaderSource(a[0], agreed(a[1]))
            elif n == 'compileShader':
                GL.glCompileShader(a[0])
                done('A shader', GL.glGetShaderiv(a[0], GL.GL_COMPILE_STATUS), GL.glGetShaderInfoLog(a[0]))
            elif n == 'linkProgram':
                GL.glLinkProgram(a[0])
                done('A program', GL.glGetProgramiv(a[0], GL.GL_LINK_STATUS), GL.glGetProgramInfoLog(a[0]))
            elif n == 'bindFramebuffer': GL.glBindFramebuffer(a[0], screen if raw[1] is None else a[1])
            elif n == 'drawBuffers':
                to = [GL.GL_COLOR_ATTACHMENT0] if a[0] == [0x405] else a[0]
                GL.glDrawBuffers(len(to), (GL.GLenum * len(to))(*to))
            elif n == 'bufferData': GL.glBufferData(a[0], a[1] if isinstance(raw[1], int) else a[1].nbytes, None if isinstance(raw[1], int) else a[1], a[2])
            elif n == 'bufferSubData': GL.glBufferSubData(a[0], a[1], a[2].nbytes, a[2])
            elif n in ('texImage2D', 'texImage3D'): getattr(GL, 'gl' + n[0].upper() + n[1:])(*a[:-1], None if raw[-1] is None else a[-1])
            elif n in ('vertexAttribPointer', 'vertexAttribIPointer'): getattr(GL, 'gl' + n[0].upper() + n[1:])(*a[:-1], GL.GLvoidp(a[-1]))
            elif n.startswith('drawElements'):
                a[3] = GL.GLvoidp(a[3])
                getattr(GL, 'gl' + n[0].upper() + n[1:])(*a)
            elif n.startswith('uniformMatrix'):
                v = np.asarray(a[2], 'f4')
                getattr(GL, 'gl' + n[0].upper() + n[1:])(a[0], v.size // int(n[13]) ** 2, a[1], v)
            elif n.startswith('uniform') and n.endswith('v'):
                v = np.asarray(a[1], 'f4' if 'f' in n else 'u4' if 'ui' in n else 'i4')
                getattr(GL, 'gl' + n[0].upper() + n[1:])(a[0], v.size // int(n[7]), v)
            elif n.startswith('clearBuffer') and n.endswith('v'): getattr(GL, 'gl' + n[0].upper() + n[1:])(a[0], a[1], np.asarray(a[2], {'f': 'f4', 'u': 'u4', 'i': 'i4'}[n[11]]))
            elif n in ('deleteTexture', 'deleteBuffer', 'deleteFramebuffer', 'deleteVertexArray', 'deleteRenderbuffer', 'deleteSampler'): getattr(GL, f'glDelete{n[6:]}s')(1, [a[0]])
            else:
                f = fns.get(n) or fns.setdefault(n, getattr(GL, 'gl' + n[0].upper() + n[1:]))
                f(*a)
        except Exception as e: bad.setdefault(f'{n}: {type(e).__name__} {str(e)[:120]}', str(raw)[:120])
    for k, v in list(bad.items())[:5]: print('card:', k, v)
    return shots


rows = []
for arg in sys.argv[2:]:
    notes, _, name = arg.partition('=')
    rows.append((name, play(notes)))
pics = [(f'{name} {label}'.strip(), im) for name, shots in rows for label, im in shots]
if len(rows) > 1: # the same picture of each, one above the other
    n = len(rows[0][1])
    cols = n
else:
    n = len(pics)
    cols = int(np.ceil(np.sqrt(n)))
if not pics: sys.exit('no pictures: end with a shot or film step')
w, h = pics[0][1].size
sheet = Image.new('RGB', (cols * w, -(-len(pics) // cols) * h))
pen = ImageDraw.Draw(sheet)
for i, (label, im) in enumerate(pics):
    x, y = i % cols * w, i // cols * h
    sheet.paste(im, (x, y))
    pen.text((x + 6, y + 4), label, 'white', font_size=16, stroke_width=2, stroke_fill='black')
sheet.save(sys.argv[1])
if len(rows) == 2:
    for (label, a), (_, b) in zip(rows[0][1], rows[1][1]):
        d = np.abs(np.asarray(a, 'i2') - np.asarray(b, 'i2')).max(2)
        print(f'{label}: {(d > 8).mean() * 100:.1f}% of the picture changed')
