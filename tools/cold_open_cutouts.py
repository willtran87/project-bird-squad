"""Cutouts and clean backgrounds for the cold open.

Each painting is split into a bird and the city behind it. The hole the bird
leaves is filled from the rest of the same painting (patch match, coarse to
fine), so the two can slide past each other. Results are cached in
.generated/cold-open/, which git ignores.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace('\\', '/')+'/'
CARD, CACHE = R+'.generated/imagegen/tarot/selected/', R+'.generated/cold-open/'

# The usable part of a card, inside its border: 765 px wide, so 1280/765 on stage.
X0, X1, Y0, Y1 = 130, 895, 235, 1240

SWIFT = [(347,460),(374,470),(400,484),(424,500),(453,522),(478,545),(503,567),(528,596),(551,626),(567,651),(575,670),(574,701),(578,726),(593,737),(616,738),(641,743),(657,754),(668,767),(680,774),(686,781),(670,783),(655,785),(660,801),(668,820),(651,811),(632,817),(603,828),(591,836),(562,851),(553,857),(537,878),(516,901),(487,928),(453,953),(416,982),(378,1003),(341,1017),(310,1027),(304,1024),(320,1007),(341,980),(362,953),(382,926),(403,897),(414,872),(422,851),(428,842),(414,832),(399,822),(370,815),(341,810),(318,804),(345,795),(374,784),(391,778),(380,759),(372,736),(369,718),(378,718),(408,727),(437,738),(452,740),(460,736),(458,713),(457,676),(449,651),(443,630),(432,611),(422,588),(410,568),(397,545),(387,526),(378,511),(364,488)]
HARRIER = [(244,363),(262,374),(265,359),(301,386),(346,413),(392,443),(426,461),(451,472),(480,504),(501,543),(512,554),(533,565),(551,579),(565,581),(578,575),(605,572),(633,579),(651,595),(660,615),(660,635),(642,634),(626,650),(626,670),(646,688),(678,709),(701,729),(715,752),(728,779),(751,811),(771,834),(793,850),(790,861),(771,865),(746,861),(724,850),(696,838),(665,811),(642,797),(619,777),(596,756),(565,736),(528,720),(515,727),(518,738),(510,752),(524,779),(521,797),(508,788),(499,761),(496,736),(494,729),(469,736),(469,775),(462,790),(433,793),(405,788),(380,796),(373,784),(365,775),(340,775),(335,765),(301,729),(283,688),(328,675),(374,670),(403,659),(405,643),(417,627),(401,611),(385,584),(365,552),(342,520),(301,481),(278,452),(255,415),(242,381)]
SPARROW = [(219,578),(249,542),(258,516),(280,488),(318,469),(361,468),(405,484),(439,506),(452,488),(480,469),(489,447),(518,425),(549,381),(580,331),(611,291),(630,281),(631,300),(627,322),(642,319),(642,334),(661,312),(699,266),(736,231),(746,238),(742,256),(774,231),(786,238),(783,262),(808,262),(810,284),(799,306),(814,309),(811,328),(805,347),(812,353),(796,381),(796,406),(774,434),(758,469),(736,500),(714,534),(711,566),(702,578),(718,584),(742,600),(768,631),(789,675),(796,706),(780,744),(749,778),(728,786),(761,809),(805,831),(855,853),(886,872),(880,888),(842,891),(839,909),(818,909),(780,884),(742,859),(705,844),(661,856),(636,872),(621,900),(649,928),(646,950),(618,925),(599,925),(580,947),(592,975),(580,972),(571,989),(558,975),(555,950),(580,916),(611,881),(561,869),(549,894),(511,916),(468,928),(464,959),(442,972),(427,969),(455,1006),(452,1022),(439,1006),(405,978),(368,972),(336,975),(330,981),(333,969),(368,959),(386,953),(349,944),(324,944),(324,931),(355,938),(330,919),(349,912),(374,928),(399,950),(430,928),(474,906),(471,894),(486,869),(492,850),(455,819),(430,800),(433,831),(424,839),(408,819),(392,775),(361,706),(349,694),(352,756),(366,788),(355,791),(341,775),(336,725),(336,694),(321,678),(319,653),(327,644),(299,616),(274,591),(261,582)]
FALCON = [(228,940),(260,900),(281,872),(286,836),(316,772),(339,731),(363,678),(386,631),(428,598),(425,578),(436,542),(466,522),(472,501),(498,482),(528,478),(536,457),(560,425),(586,404),(634,398),(675,404),(710,425),(728,432),(745,448),(748,466),(745,478),(734,466),(716,469),(707,498),(725,522),(722,538),(698,534),(722,557),(731,578),(725,604),(745,619),(754,642),(769,689),(774,731),(763,789),(748,831),(734,848),(728,872),(726,940)]
LEDGE = [(384,1030),(440,1020),(520,1010),(600,1003),(680,996),(760,988),(812,980),(806,962),(822,975),(830,985),(845,990),(850,960),(862,940),(858,918),(880,908),(890,915),(884,945),(900,925),(940,900),(940,1300),(330,1300),(338,1180),(352,1130),(380,1118),(400,1112),(386,1100)]


def polygon_mask(points, size=(1024, 1536), grow=0.0, soft=0.7):
    z = 4
    im = Image.new('L', (size[0]*z, size[1]*z))
    ImageDraw.Draw(im).polygon([(x*z, y*z) for x, y in points], fill=255)
    im = im.resize(size, Image.LANCZOS)
    if grow > 0: im = im.filter(ImageFilter.MaxFilter(int(grow)*2+1))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(soft))).astype(np.float32)/255


def snap(rgb, points, band=5):
    """Pull a hand-drawn outline onto the painting's own edge, inside a narrow band."""
    from skimage.color import rgb2lab
    from skimage.segmentation import random_walker
    m = polygon_mask(points, soft=.01) > .5
    ys, xs = np.nonzero(m); p = 24
    y0, y1, x0, x1 = max(0, ys.min()-p), ys.max()+p, max(0, xs.min()-p), xs.max()+p
    m = m[y0:y1, x0:x1]; lab = rgb2lab(rgb[y0:y1, x0:x1]).astype(np.float64)
    lab = nd.gaussian_filter(lab, (.6, .6, 0))
    marks = np.zeros(m.shape, np.int32)
    marks[nd.binary_erosion(m, iterations=band)] = 1
    thin = m & ~nd.binary_dilation(nd.binary_erosion(m, iterations=band), iterations=band+2)
    marks[nd.binary_erosion(thin, iterations=1)] = 1   # claws, cords and feather tips
    marks[~nd.binary_dilation(m, iterations=band)] = 2
    prob = random_walker(lab, marks, beta=90, mode='cg_j', channel_axis=2, return_full_prob=True)[0]
    prob = .5*prob+.5*nd.gaussian_filter(m.astype(np.float64), 1.0)   # the outline still has a say
    a = np.clip((nd.gaussian_filter(prob, .7)-.42)/.22, 0, 1)
    out = np.zeros(rgb.shape[:2], np.float32); out[y0:y1, x0:x1] = a
    return out


def complete(rgb, hole, rows=.0009, patch=7, seed=2, unique=None):
    """Fill `hole` with texture from elsewhere in the picture, preferring the same height.
    Nothing in `unique` is copied: there is only one sun."""
    rng = np.random.default_rng(seed); pyr = [(rgb.astype(np.float32), hole, np.zeros_like(hole) if unique is None else unique)]
    while min(pyr[-1][1].shape) > 70:
        a, h, u = pyr[-1]; H2, W2 = a.shape[0]//2, a.shape[1]//2
        w = (~h).astype(np.float32)[..., None]; box = lambda v: v[:H2*2, :W2*2].reshape(H2, 2, W2, 2, -1).mean((1, 3))
        pyr.append((box(a*w)/np.maximum(box(w), 1e-3), box(h.astype(np.float32)[..., None])[..., 0] > .01, box(u.astype(np.float32)[..., None])[..., 0] > .01))
    nnf = None; r = patch//2
    oy, ox = [v.ravel() for v in np.mgrid[-r:r+1, -r:r+1]]
    for level, (a, h, u) in enumerate(reversed(pyr)):
        Hh, Ww = h.shape; a = a.copy()
        ok = nd.binary_erosion(~h & ~u, np.ones((patch, patch)), border_value=0); sy, sx = np.nonzero(ok)
        ty, tx = np.nonzero(h); n = len(ty)
        if nnf is None:
            idx = nd.distance_transform_edt(h, return_distances=False, return_indices=True); a[h] = a[idx[0][h], idx[1][h]]
            pick = rng.integers(0, len(sy), n); my, mx = sy[pick], sx[pick]
        else:
            py, px = np.minimum(ty//2, nnf[0].shape[0]-1), np.minimum(tx//2, nnf[0].shape[1]-1)
            my, mx = np.clip(nnf[0][py, px]*2+ty % 2, 0, Hh-1), np.clip(nnf[1][py, px]*2+tx % 2, 0, Ww-1)
            bad = ~ok[my, mx]; pick = rng.integers(0, len(sy), bad.sum()); my[bad], mx[bad] = sy[pick], sx[pick]
            a[h] = a[my, mx]
        lookup = np.full(h.shape, -1); lookup[ty, tx] = np.arange(n)
        Py, Px = np.clip(ty[:, None]+oy, 0, Hh-1), np.clip(tx[:, None]+ox, 0, Ww-1)
        lam = rows*(2**(2*(len(pyr)-1-level)))
        for it in range(8 if level < len(pyr)-1 else 3):
            tgt = a[Py, Px]
            cost = lambda y, x: ((a[y[:, None]+oy, x[:, None]+ox]-tgt)**2).sum((1, 2))+lam*np.abs(y-ty)
            best = cost(my, mx)
            def consider(cy, cx):
                nonlocal best
                good = (cy >= r) & (cy < Hh-r) & (cx >= r) & (cx < Ww-r); good[good] = ok[cy[good], cx[good]]
                cy, cx = np.where(good, cy, my), np.where(good, cx, mx); c = cost(cy, cx); win = c < best
                my[win], mx[win] = cy[win], cx[win]; best = np.where(win, c, best)
            for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                q = lookup[np.clip(ty-dy, 0, Hh-1), np.clip(tx-dx, 0, Ww-1)]; has = q >= 0
                consider(np.where(has, my[q]+dy, my), np.where(has, mx[q]+dx, mx))
            span = max(Hh, Ww)//2
            while span > 1:
                consider(my+rng.integers(-span//4-1, span//4+2, n), mx+rng.integers(-span, span+1, n)); span //= 3
            # Vote: every overlapping patch suggests a colour, good matches loudest.
            w = np.exp(-best/(np.percentile(best, 60)+1e-6)*2)+1e-4
            acc, wt = np.zeros((h.size, 3)), np.zeros(h.size)
            for k in range(len(oy)):
                at = Py[:, k]*Ww+Px[:, k]; ww = w*np.exp(-(oy[k]**2+ox[k]**2)/(3. if level < len(pyr)-1 else .7)); src = a[my+oy[k], mx+ox[k]]
                wt += np.bincount(at, ww, h.size)
                for c in range(3): acc[:, c] += np.bincount(at, ww*src[:, c], h.size)
            f = h.ravel(); a[h] = (acc[f]/np.maximum(wt[f], 1e-12)[:, None]).astype(np.float32)
        ny, nx = np.zeros(h.shape, np.int64), np.zeros(h.shape, np.int64); ny[ty, tx], nx[ty, tx] = my, mx
        yy, xx = np.nonzero(~h); ny[yy, xx], nx[yy, xx] = yy, xx; nnf = (ny, nx)
    return a


# What the first fill gets wrong, in clean-picture pixels. An area to fill again:
# (points, thickness), or (points, 0) for everything inside them.
TOUCHUPS = {'leap': [(((228,486),(262,556)), 22), (((210,747),(250,747)), 18), (((676,712),(716,742)), 40), (((298,266),(342,230)), 14),
    (((586,228),(700,228),(765,232),(765,246),(746,280),(704,358),(703,492),(690,462),(684,410),(681,338),(655,320),(630,336),(630,392),(640,408),(655,410),(668,440),(668,498),(655,488),(586,400)), 0)],
    'harrier': [(p, 14) for p in [((214,226),(320,374)), ((294,226),(366,334)), ((194,276),(224,302)), ((234,428),(274,482)), ((228,506),(260,548)), ((272,504),(336,562)),
        ((406,408),(444,474)), ((438,422),(490,498)), ((512,504),(544,546)), ((538,510),(668,618)), ((420,496),(442,512)), ((300,430),(366,400)), ((150,444),(166,482))]]}
# A piece of skyline to repeat: left, top, right, bottom, then where it goes, and mirrored or not.
CLONES = {'leap': [((190, 578, 256, 690), 258, False), ((190, 578, 256, 690), 322, True), ((190, 578, 256, 690), 386, False)]}
# Landmarks that must not be copied into a gap: boxes, and the cables over the storm city.
UNIQUE = {'leap': [(40, 560, 145, 665)], 'harrier': [(0, 30, 45, 320), (730, 220, 765, 320), (735, 510, 765, 610), (585, 90, 705, 370), (540, 200, 590, 330)]}
CABLES = {'harrier': [((0,138),(50,216),(120,312),(183,396),(226,432)), ((0,312),(50,404),(110,495),(225,630),(330,750),(475,915)), ((0,478),(100,562),(200,638),(340,722),(460,764),(705,838)),
    ((110,1005),(260,925),(410,790),(520,705),(606,628)), ((524,450),(615,408),(690,365),(765,315)), ((640,588),(684,530),(765,425)), ((560,745),(690,690),(765,630)), ((165,200),(240,330))]}

def split(card, outlines, name):
    """Returns (clean background, [cutout alpha, ...]) for the usable part of a card, cached."""
    os.makedirs(CACHE, exist_ok=True)
    stem = f'{CACHE}{name}'
    rgb = np.asarray(Image.open(f'{CARD}{card}.png').convert('RGB')).astype(np.float32)/255
    files = [f'{stem}-a{i}.png' for i in range(len(outlines))]
    if not all(os.path.exists(f) for f in files):
        for f, o in zip(files, outlines): Image.fromarray((snap(rgb, o)*255).astype(np.uint8)[Y0:Y1, X0:X1]).save(f)
    alphas = [np.asarray(Image.open(f)).astype(np.float32)/255 for f in files]
    fill, clean = f'{stem}-fill.png', f'{stem}-clean.png'; read = lambda f: np.asarray(Image.open(f)).astype(np.float32)/255
    unique = np.zeros(alphas[0].shape, bool)
    for l, t, r, b in UNIQUE.get(name, []): unique[t:b, l:r] = True
    im = Image.new('L', (X1-X0, Y1-Y0)); d = ImageDraw.Draw(im)
    for points in CABLES.get(name, []): d.line(points, fill=255, width=15)
    unique |= np.asarray(im) > 0
    if not os.path.exists(fill):
        hole = np.zeros(alphas[0].shape, bool)
        # The dawn sky shows every leftover edge, so its birds are cut out more widely.
        wide = name == 'leap'
        for a, o in zip(alphas, outlines): hole |= nd.binary_dilation((a > .02) | (wide & (polygon_mask(o)[Y0:Y1, X0:X1] > .02)), iterations=7 if wide else 4)
        Image.fromarray((np.clip(complete(rgb[Y0:Y1, X0:X1], hole, unique=unique if wide else None), 0, 1)*255).astype(np.uint8)).save(fill)
    if not os.path.exists(clean):
        full = read(fill); im = Image.new('L', (X1-X0, Y1-Y0)); d = ImageDraw.Draw(im)
        for points, width in TOUCHUPS.get(name, []):
            if not width: d.polygon(points, fill=255); continue
            d.line(points, fill=255, width=width)
            for x, y in points: d.ellipse([x-width/2, y-width/2, x+width/2, y+width/2], fill=255)
        if name in TOUCHUPS: full = np.clip(complete(full, np.asarray(im) > 0, .004, unique=unique), 0, 1)
        for (l, t, r, b), x, flip in CLONES.get(name, []):
            piece = full[t:b, l:r][:, ::-1 if flip else 1].copy(); h, w = piece.shape[:2]
            soft = np.clip(np.minimum(np.arange(w)+1, w-np.arange(w))/6, 0, 1)[None]*np.clip((h-np.arange(h))/50, 0, 1)[:, None]*np.clip(np.arange(h)/12, 0, 1)[:, None]
            full[t:b, x:x+w] = full[t:b, x:x+w]*(1-soft[..., None])+piece*soft[..., None]
        Image.fromarray((np.clip(full, 0, 1)*255).astype(np.uint8)).save(clean)
    return np.asarray(Image.open(clean)).astype(np.float32)/255, rgb[Y0:Y1, X0:X1], alphas


PAINTINGS = {
    'harrier': ('swords_outrider', [HARRIER]), 'swift': ('wands_outrider', [SWIFT]),
    'falcon': ('wands_elder', [FALCON]), 'leap': ('major_00', [SPARROW, LEDGE]),
}
def load(name): return split(*PAINTINGS[name], name)


if __name__ == '__main__':
    import sys, time
    t = time.time(); load(sys.argv[1]); print(sys.argv[1], round(time.time()-t, 1), 's')
