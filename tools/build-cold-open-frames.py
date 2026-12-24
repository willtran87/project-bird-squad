"""Build the cold open's pictures from paintings the game already owns.

Writes layered pictures to assets/runtime/cold-open/ and their places on the
1280x720 stage to src/game/cold-open/plates.json. Pass shot numbers to rebuild
only those. A name ending in `-light` is added on top of the picture below it:
dark + light = the scene fully lit, so the film can switch a city on and off.

Reads the tarot and enemy masters in .generated/, which git ignores.
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cold_open_cutouts as cut
from cold_open_cutouts import R, X0, Y0

OUT, PLACES = R+'assets/runtime/cold-open', R+'src/game/cold-open/plates.json'
LEADERS, ENEMIES = R+'assets/runtime/flock/leaders/', R+'.generated/imagegen/enemies/selected/'
W, H = 1280, 720
K = W/(cut.X1-cut.X0)     # stage pixels per painting pixel
AMBER, CYAN, TEAL, LILAC, ICE, GOLD = [np.array(c, np.float32)/255 for c in
    ((255,196,104), (120,226,240), (84,214,200), (236,132,220), (206,230,255), (250,184,62))]


# ---- light and colour -------------------------------------------------------

def grade(a, mul=(1, 1, 1), sat=1.0, gamma=1.0):
    l = a @ np.array((.3, .59, .11), np.float32)
    return np.clip(l[..., None]+(a-l[..., None])*sat, 0, 1)**gamma*np.array(mul, np.float32)

def windows(a):
    """0..1 where a pixel is a lamp or a lit window: brighter than its surroundings."""
    m = a.max(2); return np.clip((m-nd.gaussian_filter(m, 9)-.10)*5, 0, 1)*np.clip((m-.30)*4, 0, 1)

def powercut(a, mul=(.46, .52, .74), sat=.6, keep=.10):
    """The same place with the lights off."""
    w = windows(a)[..., None]; soft = np.stack([nd.gaussian_filter(a[..., c], 5) for c in range(3)], 2)
    return grade(a*(1-w)+np.minimum(a, soft)*w*(1-keep)+a*w*keep*.6, mul, sat, 1.12)

def glow(shape, x, y, r, color, k=1.0, squash=1.0, power=2.2):
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    return (np.clip(1-np.hypot(xx-x, (yy-y)/squash)/r, 0, 1)**power*k)[..., None]*color

def screen(a, b): return 1-(1-np.clip(a, 0, 1))*(1-np.clip(b, 0, 1))

def bokeh(a, r=11, gain=2.4):
    """Out of focus, with the lamps opening into soft discs."""
    yy, xx = np.mgrid[-r:r+1, -r:r+1]; disc = (xx*xx+yy*yy <= r*r).astype(np.float32); disc /= disc.sum()
    from scipy.signal import fftconvolve
    hot = a*(1+windows(a)[..., None]*gain*4); pad = np.pad(hot, ((r, r), (r, r), (0, 0)), 'edge')
    return np.clip(np.stack([fftconvolve(pad[..., c], disc, 'valid') for c in range(3)], 2), 0, 1.6)

def shape(rgb, alpha):
    """Rounded normals and depth from a flat cutout, so light can wrap around it."""
    al = np.clip(alpha, 0, 1); size = max(alpha.shape)/1000
    d = nd.distance_transform_edt(al > .5)
    big = nd.gaussian_filter(np.minimum(d, 60*size), 7*size); small = nd.gaussian_filter(rgb.mean(2)*al, 1.2)
    ny, nx = np.gradient(big/size+small*5)
    n = np.sqrt(nx*nx+ny*ny+.28); by, bx = np.gradient(big/size); m = np.sqrt(bx*bx+by*by+.20)
    return -nx/n, -ny/n, d/size, -bx/m, -by/m

def rim(rgb, alpha, color, angle, width=20, k=1.0, body=.35):
    """Light from `angle` (degrees, 0 = right, 90 = above) catching feathers and cloth."""
    nx, ny, d, bx, by = shape(rgb, alpha); t = np.radians(angle); l = rgb.mean(2)
    facing, form = [np.clip(u*np.cos(t)-v*np.sin(t), 0, 1) for u, v in ((nx, ny), (bx, by))]
    form = form*np.exp(-d/(width*4.5))
    texture = .30+1.25*np.clip(l/(nd.gaussian_filter(l*alpha, 14)/np.maximum(nd.gaussian_filter(alpha, 14), .05)+.03)*.5, 0, 1.3)
    edge = np.exp(-d/width)*facing**1.1
    e = (edge*texture*1.15+form**1.4*body*texture*(.35+l))*k
    return np.clip(e[..., None]*color*alpha[..., None], 0, 1)

def cutout(path, box=None, flip=False):
    im = Image.open(path).convert('RGBA')
    if box: im = im.crop(box)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    a = np.asarray(im).astype(np.float32)/255; return a[..., :3], a[..., 3]

def scale(a, s):
    im = Image.fromarray((np.clip(a, 0, 1)*255).astype(np.uint8)); return np.asarray(im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)).astype(np.float32)/255

def fit(a, w=W, h=H):
    return np.asarray(Image.fromarray((np.clip(a, 0, 1)*255).astype(np.uint8)).resize((w, h), Image.LANCZOS)).astype(np.float32)/255

def over(base, rgb, alpha, x, y):
    """Paste with the top left corner at x, y; clipped to the base."""
    h, w = alpha.shape; X, Y = round(x), round(y)
    x0, y0, x1, y1 = max(0, X), max(0, Y), min(base.shape[1], X+w), min(base.shape[0], Y+h)
    a = alpha[y0-Y:y1-Y, x0-X:x1-X, None]; out = base.copy()
    out[y0:y1, x0:x1] = out[y0:y1, x0:x1]*(1-a)+rgb[y0-Y:y1-Y, x0-X:x1-X]*a; return out


# ---- layers -----------------------------------------------------------------

class Shot:
    def __init__(self, n): self.n, self.places = n, {}
    def add(self, name, rgb, cx, cy, zoom, alpha=None, quality=80):
        """Save one layer centred at cx, cy on the stage; `zoom` is stage pixels per picture pixel."""
        key = f'shot-{self.n:02d}-{name}'; h, w = rgb.shape[:2]; a = np.clip(rgb, 0, 1)
        if alpha is not None: a = np.dstack([a, np.clip(alpha, 0, 1)])
        im = Image.fromarray((a*255+.5).astype(np.uint8))
        box = im.getchannel('A').point(lambda v: 255 if v > 5 else 0).getbbox() if alpha is not None else \
            im.convert('L').point(lambda v: 255 if v > 5 else 0).getbbox() if name.endswith('-light') else (0, 0, w, h)
        im = im.crop(box); cx += ((box[0]+box[2])/2-w/2)*zoom; cy += ((box[1]+box[3])/2-h/2)*zoom
        im.save(f'{OUT}/{key}.webp', quality=quality, method=6)
        self.places[key] = [round(cx, 1), round(cy, 1), round(im.width*zoom, 1), round(im.height*zoom, 1)]

def at(px, py, middle):
    """Painting coordinates to the stage, with painting row `middle` at its centre."""
    return (px-X0)*K, H/2+(py-middle)*K

def rows(a, top, bottom): return a[top-Y0:bottom-Y0]

def place(shot, name, rgb, top, middle, alpha=None, **kw):
    """A layer cut straight from a painting, whose first row is `top`."""
    shot.add(name, rgb, W/2, H/2+(top+rgb.shape[0]/2-middle)*K, K, alpha, **kw)


# ---- the shots --------------------------------------------------------------

def s1():   # the tower sends the call; the city lights under it
    s = Shot(1); clean, rgb, (bird,) = cut.load('harrier'); top, bottom, mid = 235, 1010, 545
    city = grade(rows(clean, top, bottom), (1.06, 1.0, 1.04), 1.18); dark = powercut(rows(clean, top, bottom), (.50, .55, .80), .75)
    x, y = 770, 372-top
    lit = screen(city*1.04, glow(city.shape, x-X0, y, 330, AMBER, .55)); lit = screen(lit, glow(city.shape, 480, 545-top, 520, AMBER, .22, .28))
    place(s, 'base', dark, top, mid); place(s, 'base-light', lit-dark, top, mid, quality=74)
    small = .56; ox, oy = 450-X0-rgb.shape[1]/2, 610-Y0-rgb.shape[0]/2; where = (430-ox*K*small, 400-oy*K*small, K*small)
    s.add('bird', grade(rgb, (.56, .60, .80), .9), *where, bird)
    s.add('bird-light', rim(rgb, bird, AMBER, 40, 16, 1.1, .5), *where, quality=74); return s

def s2():   # the falcon passes it on
    s = Shot(2); clean, rgb, (bird,) = cut.load('falcon'); top, bottom, mid = 270, 880, 560
    city = grade(rows(clean, top, bottom), (1.12, 1.08, 1.12), 1.15); dark = powercut(rows(clean, top, bottom), (.60, .60, .86), .8)
    lit = screen(city, glow(city.shape, 330, 285-top, 420, AMBER, .30, .5))
    place(s, 'base', dark, top, mid); place(s, 'base-light', lit-dark, top, mid, quality=74)
    body = rgb[:905-Y0]; al = bird[:905-Y0].copy()
    place(s, 'bird', grade(body, (.80, .80, .94), 1.0), Y0, mid, al)
    place(s, 'bird-light', rim(body, al, AMBER, 165, 22, 1.1, .4)+rim(body, al, CYAN, 20, 14, .7, .2), Y0, mid, quality=74); return s

def s3():   # the swift carries it over the rooftops
    s = Shot(3); clean, rgb, (bird,) = cut.load('swift'); top, bottom, mid = 235, 1240, 737
    city = grade(clean, (1.10, 1.06, 1.08), 1.12); dark = powercut(clean, (.50, .52, .80), .75, .16)
    place(s, 'base', dark, top, mid); place(s, 'base-light', city-dark, top, mid, quality=72)
    small = .60; b, al = scale(rgb, 1), bird
    cx, cy = at(X0+(cut.X1-X0)/2, Y0+rgb.shape[0]/2, 737); bx, by = 495-X0-(cut.X1-X0)/2, 745-Y0-rgb.shape[0]/2
    s.add('bird', grade(b, (.92, .90, 1.0), 1.0), W/2-bx*K*small, H/2-by*K*small, K*small, al)
    s.add('bird-light', rim(b, al, AMBER, 60, 14, 1.0, .5), W/2-bx*K*small, H/2-by*K*small, K*small, quality=74); return s

def skyline(blur=8, top=330, height=432, width=765):
    """The storm city, thrown out of focus behind a close-up."""
    clean, _, _ = cut.load('harrier'); return fit(bokeh(rows(clean, top, top+height)[:, :width], blur))

def portrait(path, zoom, x, y, dark, flip=False, box=None):
    """A bird cut at the chest: its picture in the dark, its alpha, and where it goes."""
    rgb, al = cutout(path, box, flip); rgb, al = scale(rgb, zoom), scale(al, zoom); return grade(rgb, *dark), rgb, al, x, y

def s4():   # the Crow cuts it
    s = Shot(4); sky = skyline(9); dark = grade(sky, (.26, .29, .46), .8)
    lit = screen(grade(sky, (.62, .58, .70), 1.0), glow(sky.shape, -60, 330, 980, AMBER, .75))
    s.add('base', dark, W/2, H/2, 1); s.add('base-light', lit-dark, W/2, H/2, 1, quality=74)
    night, rgb, al, x, y = portrait(ENEMIES+'tar_crowned_crow.png', 1.30, 490, 66, ((.34, .34, .50), .9, 1.05), box=(130, 60, 1024, 700))
    violet = np.array((.55, .50, 1.0), np.float32)
    cx, cy = x+al.shape[1]/2, y+al.shape[0]/2
    s.add('bird', screen(night, rim(rgb, al, violet, 60, 13, .55, .12)), cx, cy, 1, al)
    fall = np.clip(1.5-np.linspace(0, 1.9, al.shape[1]), 0, 1)[None, :, None]   # it comes from the left and does not reach round
    s.add('bird-light', rim(rgb, al, AMBER, 172, 34, 1.3, .62)*fall, cx, cy, 1, quality=76); return s

def slanted(i, lean=54, n=4):
    """Panel `i` of four: the mask of a slanted strip."""
    w = W/n; m = Image.new('L', (W*2, H*2)); l, r = i*w, (i+1)*w; g = 3
    left = (-200, -200) if i == 0 else (l+lean/2+g, l-lean/2+g); right = (W+200, W+200) if i == n-1 else (r+lean/2-g, r-lean/2-g)
    ImageDraw.Draw(m).polygon([(left[0]*2, 0), (right[0]*2, 0), (right[1]*2, H*2), (left[1]*2, H*2)], fill=255)
    return np.asarray(m.resize((W, H), Image.LANCZOS)).astype(np.float32)/255

def panel(s, i, back, bird, x, y, color, angle, lit_mul, width=24, halo=.8):
    """One slanted panel: a dark picture, and the light that wakes it."""
    night, rgb, al = bird; m = slanted(i); cx = x+al.shape[1]*.42
    dark = over(grade(back, (.20, .23, .36), .7), night, al, x, y)
    hx, hy = (i+.5)*W/4, 235; behind = np.zeros((H, W, 3), np.float32)+grade(back, (.55, .55, .62), 1.0)
    behind = screen(behind, glow((H, W), hx, hy, 430, color, halo))
    yy, xx = np.mgrid[0:H, 0:W]; d = np.hypot(xx-hx, yy-hy)
    for r, k in ((150, .9), (236, .6), (336, .35)):
        behind = screen(behind, (np.exp(-((d-r)/2.2)**2)*k+np.where(d < r, np.exp((d-r)/26), np.exp((r-d)/5))*k*.28)[..., None]*color)
    lit = over(behind, screen(grade(rgb, lit_mul, 1.05), rim(rgb, al, color, angle, width, 1.1, .45)), al, x, y)
    s.add(f'panel{i}', dark, W/2, H/2, 1, m); s.add(f'panel{i}-light', np.clip(lit-dark, 0, 1)*m[..., None], W/2, H/2, 1, quality=76)

def s5():   # four gates close
    s = Shot(5); sky = skyline(10, 300)
    red, cold, sea, violet = [np.array(c, np.float32) for c in ((1, .25, .22), (.62, .74, 1), (.30, .80, .82), (.60, .48, 1))]
    for i, (name, box, z, x, y, flip, color, angle) in enumerate([
        ('roost_warden', (60, 0, 1155, 900), .80, -222, 95, False, cold, 60), ('spire_beacon_breaker', (420, 0, 1536, 760), 1.0, 2, 70, False, red, 70),
        ('canal_heron_boss', (0, 0, 1024, 900), .90, 372, 84, False, sea, 120), ('tar_crowned_crow', (130, 60, 1024, 800), .94, 868, 70, False, violet, 60)]):
        rgb, al = cutout(ENEMIES+name+'.png', box, flip); rgb, al = scale(rgb, z), scale(al, z)
        panel(s, i, sky, (screen(grade(rgb, (.24, .25, .36), .8), rim(rgb, al, color, angle, 12, .5, .08)), rgb, al), x, y, color, angle, (.62, .62, .72), 22, .55)
    return s

def leader_fool(rgb):
    """The Fool's painting in the Leader's colours: orange hood, charcoal patch, rufous crown."""
    a = np.zeros((1536, 1024, 3), np.float32); a[Y0:Y0+rgb.shape[0], X0:X0+rgb.shape[1]] = rgb
    def poly(p, blur=1.2): return cut.polygon_mask(p, soft=blur)
    mx, mn = a.max(2), a.min(2); sat = (mx-mn)/np.maximum(mx, 1e-4)
    blue = np.clip((a[..., 2]-a[..., 0])/np.maximum(mx, 1e-4)*9+.2, 0, 1)*np.clip(sat*9-.4, 0, 1)
    hood = poly([(425,500),(475,450),(545,475),(545,565),(585,720),(525,805),(440,860),(335,745),(300,640),(362,600)])
    patch = poly([(428,640),(470,618),(505,672),(450,712)])
    k = (blue*hood*(1-patch))[..., None]; a = a*(1-k)+np.clip(mx[..., None]*np.array((1.62, .66, .29), np.float32), 0, 1)*k
    k = (blue*patch)[..., None]; a = a*(1-k)+mx[..., None]*np.array((.42, .42, .46), np.float32)*k
    crown = poly([(238,545),(262,492),(300,466),(362,458),(372,500),(318,512),(282,548)], 5)
    k = (crown*np.clip(1.5-sat*2.2, 0, 1)*np.clip((.62-a.mean(2))*9, 0, 1))[..., None]
    a = a*(1-k)+a.mean(2, keepdims=True)*np.array((1.12, .58, .32), np.float32)*k
    return a[Y0:Y0+rgb.shape[0], X0:X0+rgb.shape[1]]

def s6():   # the ledge she will leap from, at night, in the rain
    s = Shot(6); clean, rgb, (_, ledge) = cut.load('leap'); top, bottom, mid = 640, 1240, 940
    day = rows(clean, top, bottom); l = day.mean(2, keepdims=True)
    yy = np.arange(top, bottom, dtype=np.float32)[:, None, None]; sky = np.clip((900-yy)/160, 0, 1)
    night = l**1.5*np.array((.30, .40, .66), np.float32)*(1-.42*sky)+np.array((.020, .032, .070), np.float32)
    w = windows(day)[..., None]*(1-sky)
    lit = night+w*day*np.array((1.0, .82, .55), np.float32)*.9; lit = screen(lit, np.stack([nd.gaussian_filter(w[..., 0], 6)]*3, 2)*AMBER*.35)
    place(s, 'base', night, top, mid); place(s, 'base-light', lit-night, top, mid, quality=74)
    stone = grade(rgb, (.30, .37, .60), .55, 1.05); cold = np.array((.55, .72, 1.0), np.float32)
    place(s, 'ledge', screen(stone, rim(rgb, ledge, cold, 100, 9, .45, .10)), Y0, mid, ledge)
    b, al = cutout(LEADERS+'fledgling-flock-combat-back-ne.png', flip=True); b, al = scale(b, .30), scale(al, .30)
    ys, xs = np.nonzero(al > .3); fx, fy = at(520, 1046, mid)
    s.add('bird', screen(grade(b, (.42, .46, .68), .85), rim(b, al, cold, 115, 16, .8, .25)), fx-(xs.min()+xs.max())/2+al.shape[1]/2, fy-ys.max()+al.shape[0]/2, 1, al); return s

def beak(rgba, lower=24, upper=7):
    """Open the Leader's beak: turn each half about the corner of the mouth and paint the inside."""
    a = np.asarray(rgba).copy(); low = [(636,219),(650,213),(662,208),(680,204),(700,206),(735,207),(736,211),(720,218),(705,226),(690,233),(675,238),(655,236),(642,229)]
    high = [(633,219),(648,198),(656,188),(655,176),(664,167),(686,169),(702,177),(718,187),(730,198),(737,207),(722,207),(700,205),(680,203),(662,207),(650,212)]
    def part(p, turn):
        m = Image.new('L', rgba.size); ImageDraw.Draw(m).polygon(p, fill=255)
        piece = rgba.copy(); piece.putalpha(Image.fromarray(np.minimum(np.asarray(m), a[..., 3]))); return piece.rotate(turn, Image.NEAREST, center=(642, 217))
    lo, hi = part(low, -lower), part(high, upper); out = rgba.copy(); d = ImageDraw.Draw(out)
    d.polygon([(640,226),(650,238),(688,240),(700,232),(698,205),(655,205)], fill=(16, 12, 14, 255))          # throat behind the lower half
    clear = Image.new('L', rgba.size); ImageDraw.Draw(clear).polygon([(699,176),(740,200),(740,216),(699,232)], fill=255)
    arr = np.asarray(out).copy(); arr[np.asarray(clear) > 0] = 0; out = Image.fromarray(arr); d = ImageDraw.Draw(out)
    d.polygon([(657,166),(668,160),(700,172),(698,186),(660,190)], fill=(30, 18, 14, 255))                      # brow behind the upper half
    d.polygon([(640,217),(664,203),(700,198),(716,197),(700,226),(676,226),(652,222)], fill=(58, 12, 16, 255))  # mouth
    d.polygon([(650,217),(672,211),(700,212),(708,217),(692,223),(668,222)], fill=(176, 74, 66, 255))           # tongue
    d.polygon([(660,214),(684,211),(700,213),(690,216),(668,217)], fill=(214, 112, 96, 255))
    out.alpha_composite(lo); out.alpha_composite(hi); return out

CLOSE = dict(box=(255, 75, 935, 520), zoom=2.0, x=150, y=88)
def closeup(opened):
    im = Image.open(LEADERS+'fledgling-flock-combat-front-3q.png').convert('RGBA')
    if opened: im = beak(im)
    a = np.asarray(im.crop(CLOSE['box']).transpose(Image.FLIP_LEFT_RIGHT)).astype(np.float32)/255
    return scale(a[..., :3], CLOSE['zoom']), scale(a[..., 3], CLOSE['zoom'])

def still_night(sky): return screen(grade(sky, (.24, .29, .50), .75), glow(sky.shape, 250, 250, 700, np.array((.11, .19, .38), np.float32), .8))

def s7():   # one breath
    s = Shot(7); sky = skyline(10, 470, 324, 576); cold = np.array((.60, .78, 1.0), np.float32)
    s.add('base', still_night(sky), W/2, H/2, 1)
    rgb, al = closeup(False); cx, cy = CLOSE['x']+al.shape[1]/2, CLOSE['y']+al.shape[0]/2
    s.add('bird', screen(grade(rgb, (.46, .50, .74), .86, 1.06), rim(rgb, al, cold, 150, 30, .95, .32)), cx, cy, 1, al, quality=84); return s

def s8():   # the call
    s = Shot(8); sky = skyline(10, 470, 324, 576)
    dark = still_night(sky); lit = screen(grade(sky, (.98, .62, .42), 1.0), glow(sky.shape, 330, 330, 900, np.array((1.0, .67, .34), np.float32), .85))
    s.add('base', dark, W/2, H/2, 1); s.add('base-light', lit-dark, W/2, H/2, 1, quality=74)
    rgb, al = closeup(True); cx, cy = CLOSE['x']+al.shape[1]/2, CLOSE['y']+al.shape[0]/2; night = grade(rgb, (.46, .50, .74), .86, 1.06)
    s.add('bird', night, cx, cy, 1, al, quality=84)
    edge = rim(rgb, al, AMBER, 172, 46, 1.15, .75); mouth = np.zeros(al.shape, np.float32)
    mouth[230:330, 380:610] = np.clip((rgb[230:330, 380:610, 0]-1.5*rgb[230:330, 380:610, 1])*14, 0, 1)   # light does not reach inside
    warm = screen(grade(rgb, (1.0, .86, .74), 1.08), edge*(1-.92*nd.gaussian_filter(nd.maximum_filter(mouth, 5), 1.5))[..., None])
    s.add('bird-light', np.clip(warm-night, 0, 1)*al[..., None], cx, cy, 1, quality=80); return s

def city_below(top=800, bottom=1240):
    clean, _, _ = cut.load('harrier'); a = rows(clean, top, bottom)
    return grade(a, (1.05, 1.0, 1.0), 1.2), powercut(a, (.52, .58, .86), .6)

def s9():   # nothing answers
    s = Shot(9); lit, dark = city_below(); mid = 1020
    place(s, 'base', dark, 800, mid); place(s, 'base-light', np.clip(lit*1.1-dark, 0, 1), 800, mid, quality=74); return s

def s10():  # four answers
    s = Shot(10); backs = []
    for name, top in (('falcon', 262), ('swift', 262), ('harrier', 300), ('swift', 480)):
        clean, _, _ = cut.load(name); backs.append(fit(bokeh(rows(clean, top, top+432), 10)))
    for i, (name, box, z, x, y, color) in enumerate([
        ('roostkeeper', (150, 40, 1100, 760), 1.0, -262, 104, GOLD), ('tidewarden', (330, 20, 1000, 860), .85, 226, 90, TEAL),
        ('talon', (150, 40, 1050, 740), 1.0, 414, 100, ICE), ('spark-caller', (150, 20, 1050, 740), 1.0, 756, 88, LILAC)]):
        rgb, al = cutout(LEADERS+name+'-combat-front-3q.png', box, True); rgb, al = scale(rgb, z), scale(al, z)
        panel(s, i, backs[i], (screen(grade(rgb, (.15, .17, .27), .55), rim(rgb, al, color, 165, 10, .35, .05)), rgb, al), x, y, color, 160, (.98, .95, 1.0), 26, .85)
    return s

def s11():  # five lights, and one who sees them
    s = Shot(11); lit, dark = city_below(); mid = 1020; grey = np.clip(lit*1.15-dark, 0, 1)
    grey = grey.max(2, keepdims=True)*np.array((1, 1, 1), np.float32)
    place(s, 'base', dark, 800, mid); place(s, 'base-light', grey, 800, mid, quality=72)
    rgb, al = cutout(ENEMIES+'tar_crowned_crow.png', (130, 60, 1024, 700)); z = 1.42; rgb, al = scale(rgb, z), scale(al, z)
    violet = np.array((.66, .58, 1.0), np.float32); cx, cy = 640+al.shape[1]/2, 60+al.shape[0]/2
    s.add('bird', screen(grade(rgb, (.15, .15, .24), .8), rim(rgb, al, violet, 150, 14, .5, .06)), cx, cy, 1, al)
    s.add('bird-light', rim(rgb, al, np.array((1.0, .74, .66), np.float32), 180, 30, 1.0, .5), cx, cy, 1, quality=76); return s

def s12():  # the leap
    s = Shot(12); clean, rgb, (bird, ledge) = cut.load('leap')
    place(s, 'base', grade(rows(clean, 480, 1240), (1.04, 1.0, .98), 1.12), 480, 800)
    # Bird and ledge are smaller than the painting has them, so the whole leap fits.
    z, keep = .72, .85; where = (1055, 379, z/keep); a, e = scale(bird, keep), scale(ledge, keep)
    s.add('ledge', grade(scale(rgb, keep), (.86, .80, .82), 1.05), *where, e)
    b = scale(leader_fool(rgb), keep); s.add('bird', grade(b, (1.0, .97, .96), 1.06), *where, a, quality=86)
    s.add('bird-light', rim(b, a, np.array((1.0, .80, .44), np.float32), 205, 24, 1.1, .5), *where, quality=76); return s


def build(n):
    s = globals()[f's{n}'](); return s.places

if __name__ == '__main__':
    only = [int(v) for v in sys.argv[1:]] or list(range(1, 13)); os.makedirs(OUT, exist_ok=True)
    places = json.load(open(PLACES)) if os.path.exists(PLACES) else {}
    with ProcessPoolExecutor(min(6, len(only))) as pool: results = list(pool.map(build, only))
    for n, result in zip(only, results):
        for key in [k for k in places if k.startswith(f'shot-{n:02d}-')]: del places[key]
        places.update(result)
    with open(PLACES, 'w', encoding='utf8', newline='\n') as f:
        f.write('{\n'+',\n'.join(f'  "{k}": {json.dumps(places[k])}' for k in sorted(places))+'\n}\n')
