# The first thing that runs on the rented machine (`pnpm remote card`, card.ts): card.ts writes FILES (name -> base64) and SETUP above this line
# and the rental tool uploads the whole as one script. As root it sets up the card, node, a browser and a clone of the public repository; the work
# itself runs as an ordinary user (card-machine.ts), so a test that needs a file it may not read finds one. Results: /root/out.
import base64, os, re, signal, subprocess, threading, time

T0 = time.time()
HOME, OUT = '/srv/card', '/root/out'
failed = []


def sh(name, script):
    began = time.time()
    try:
        r = subprocess.run(['bash', '-c', 'set -e\n' + script], capture_output=True, text=True, timeout=600)
        code, said = r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        code, said = 'timeout', 'not ended after 10 minutes'
    open(f'{OUT}/setup-{name}.log', 'w').write(said)
    print(f'set-up {name}: exit {code} in {time.time() - began:.0f} s', flush=True)
    if code:
        failed.append(name)
        print(said[-1500:], flush=True)


# the graphics files: most hosts hand them to the container; where one does not, they come from the driver of the same version
DRIVER = r'''if ldconfig -p | grep -qE 'libEGL_nvidia' && ls /usr/share/glvnd/egl_vendor.d /etc/vulkan/icd.d /usr/share/vulkan/icd.d 2>/dev/null | grep -qi nvidia; then echo 'the machine brings its graphics files'; exit 0; fi
v=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1); mkdir -p /tmp/d; cd /tmp/d
curl -sfLo d.run https://us.download.nvidia.com/tesla/$v/NVIDIA-Linux-x86_64-$v.run || curl -sfLo d.run https://us.download.nvidia.com/XFree86/Linux-x86_64/$v/NVIDIA-Linux-x86_64-$v.run
sh d.run -x --target /tmp/drv >/dev/null; L=/usr/lib/x86_64-linux-gnu
for f in libEGL_nvidia libGLX_nvidia libGLESv2_nvidia libGLESv1_CM_nvidia libnvidia-eglcore libnvidia-glcore libnvidia-glsi libnvidia-tls libnvidia-gpucomp libnvidia-glvkspirv libnvidia-rtcore libnvidia-allocator; do cp /tmp/drv/$f.so.$v $L/ || true; done
ln -sf libEGL_nvidia.so.$v $L/libEGL_nvidia.so.0; ln -sf libGLX_nvidia.so.$v $L/libGLX_nvidia.so.0; ln -sf libGLESv2_nvidia.so.$v $L/libGLESv2_nvidia.so.2; ln -sf libGLESv1_CM_nvidia.so.$v $L/libGLESv1_CM_nvidia.so.1; ldconfig 2>/dev/null || true
mkdir -p /usr/share/glvnd/egl_vendor.d /etc/vulkan/icd.d; cp /tmp/drv/10_nvidia.json /usr/share/glvnd/egl_vendor.d/; cp /tmp/drv/nvidia_icd.json /etc/vulkan/icd.d/'''
# node: the newest of the major .nvmrc names, as CI takes it, checked against its published sum
NODE = '''cd /tmp; base=https://nodejs.org/dist/latest-v%(node)s.x
curl -sfL $base/SHASUMS256.txt -o sums; f=$(grep -oE 'node-v[0-9.]+-linux-x64\\.tar\\.xz' sums | head -1); curl -sfL $base/$f -o $f; grep " $f\\$" sums | sha256sum -c -
tar -xJf $f -C /usr/local --strip-components=1; npm i -g %(pnpm)s >/dev/null; node -v; pnpm -v'''
CHROME = '''curl -sfLo /tmp/c.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb; apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq /tmp/c.deb libegl1 libglvnd0 libvulkan1 >/dev/null; google-chrome --version
printf '#!/bin/bash\\nexec google-chrome --ignore-gpu-blocklist --enable-gpu "$@"\\n' > /usr/local/bin/chrome-card; chmod +x /usr/local/bin/chrome-card'''
USER = f'''id card >/dev/null 2>&1 || useradd -m -d {HOME} -s /bin/bash card
chmod 711 /root; mkdir -p {HOME}/work {HOME}/run; chown -R card {OUT} {HOME}'''
# only the commits the plan names, in one request (a whole clone took over 4 minutes on a rented machine, 2026-12-23), with a second try
FETCH = f'''git='runuser -u card -- git -C {HOME}/work/repo'
runuser -u card -- git init -q {HOME}/work/repo
$git remote add origin https://github.com/%(repo)s.git
timeout 240 $git fetch -q %(fetch)s || {{ echo 'second try'; timeout 240 $git fetch -q %(fetch)s; }}'''


# What the browser itself says it draws with, asked as the user the jobs run as: a software renderer would give pictures and counts that look like an answer.
# Beside it one large 2D canvas (4096 x 3072) is painted, blurred, laid and sent to WebGL, sixteen frames in a row, and the middle time is told. chrome://gpu says
# "Canvas: Hardware accelerated" also when every canvas goes through the processor's memory, as the flags of 23-27.12 made it (the first canvas sent to
# WebGL lost the page's context there, and each one after it was painted in memory): only the frames themselves tell. A loop inside one task does not: it read 1 ms both ways.
PROBE = r"""<body><script>
const W = 4096, H = 3072, canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); };
const gpu = () => document.createElement('canvas').getContext('webgl2');
const time = async (g) => {
  const hard = canvas(), soft = canvas(), laid = canvas(), t = g.createTexture(), f = g.createFramebuffer(), ms = [];
  g.bindTexture(g.TEXTURE_2D, t);
  for (let n = 0; n < 16 && !g.isContextLost(); n++) {
    const from = performance.now();
    hard.clearRect(0, 0, W, H); hard.fillStyle = '#fff';
    for (let i = 0; i < 300; i++) hard.fillRect((i * 137 + n) % W, (i * 31) % H, 90, 20);
    soft.clearRect(0, 0, W, H); soft.filter = 'blur(6px)'; soft.drawImage(hard.canvas, 0, 0); soft.filter = 'none';
    laid.clearRect(0, 0, W, H); laid.drawImage(soft.canvas, 0, 0);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, laid.canvas);
    g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); g.bindFramebuffer(g.FRAMEBUFFER, null);
    ms.push(performance.now() - from);
    await new Promise((next) => requestAnimationFrame(next));
  }
  return { lost: g.isContextLost(), ms: ms.sort((x, y) => x - y)[ms.length >> 1] };
};
(async () => {
  const g = gpu(), e = g && g.getExtension('WEBGL_debug_renderer_info');
  const name = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none';
  let r = g ? await time(g) : { lost: false, ms: -1 };
  const lost = r.lost;
  // what the jobs would have met: the canvases after the loss
  if (lost) { await new Promise((next) => setTimeout(next, 1500)); const again = gpu(); r = again ? await time(again) : { ms: -1 }; }
  console.log('PROBE renderer=[' + name + '] lost=' + lost + ' canvas_ms=' + r.ms.toFixed(1) + ' END');
})();
</script>"""
# ms for that canvas, both read on one machine (Ryzen 9 7900X, RTX 5070, run-58, 27.12): about 2 on the card, about 146 (116 to lay, 30 to send) in memory
CANVAS_LIMIT_MS = 40


def browser_says():
    """The line the probe's page wrote, or '' when it wrote none in a minute."""
    page = f'{HOME}/run/probe.html'
    open(page, 'w').write(PROBE)
    cmd = ['runuser', '-u', 'card', '--', 'env', '-i', f'HOME={HOME}', 'PATH=/usr/local/bin:/usr/bin:/bin', '/usr/local/bin/chrome-card',
           '--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=vulkan', '--enable-logging=stderr', '--user-data-dir=/tmp/probe', f'file://{page}']
    run = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors='replace', start_new_session=True)
    end = threading.Timer(60, stop, [run])
    end.start()
    heard = []
    for line in run.stderr:
        heard.append(line)
        if 'PROBE renderer=' in line:
            break
    end.cancel()
    stop(run)
    open(f'{OUT}/setup-renderer.log', 'w').write(''.join(heard))
    return heard[-1] if heard and 'PROBE renderer=' in heard[-1] else ''


def stop(run):
    try:
        os.killpg(run.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def read_probe(line):
    """(the card's name, whether the page lost it, the canvas in ms or None) from the probe's line."""
    found = re.search(r'PROBE renderer=\[(.*)\] lost=(true|false) canvas_ms=(-?[0-9.]+) END', line)
    if not found:
        return '', False, None
    ms = float(found.group(3))
    return found.group(1), found.group(2) == 'true', ms if ms >= 0 else None


def refusal(card, lost, canvas_ms):
    """Why no job may run on what the browser said, or None."""
    if 'NVIDIA' not in card:
        return 'the browser does not draw with the card: no job runs'
    if canvas_ms is None:
        return 'the browser gave no canvas timing: no job runs'
    if lost or canvas_ms > CANVAS_LIMIT_MS:
        return f"the canvases go through the processor's memory ({canvas_ms} ms, the line is {CANVAS_LIMIT_MS}{'; the page lost the card' if lost else ''}): the long frames would be this browser's own, no job runs"
    return None


def main():
    os.makedirs(OUT, exist_ok=True)
    sh('user', USER)
    threads = [threading.Thread(target=sh, args=a) for a in (('driver', DRIVER), ('node', NODE % SETUP), ('chrome', CHROME), ('fetch', FETCH % SETUP))]
    [t.start() for t in threads]
    [t.join() for t in threads]
    if failed:
        print('the machine could not be set up:', ', '.join(failed), flush=True)
        raise SystemExit(90)
    for name, data in FILES.items():
        open(f'{HOME}/run/{name}', 'wb').write(base64.b64decode(data))
    card, lost, canvas_ms = read_probe(browser_says())
    print(f'the browser draws with: {card or "nothing it names"}; a large canvas painted and sent: {canvas_ms} ms', flush=True)
    no = refusal(card, lost, canvas_ms)
    if no:
        print(no, flush=True)
        raise SystemExit(90)
    env = {'HOME': HOME, 'PATH': '/usr/local/bin:/usr/bin:/bin', 'E2E_GPU': '1', 'CHROME_BIN': '/usr/local/bin/chrome-card', 'PAINTED_REQUIRED': '1',
           'TEST_WORKERS': '8', 'CARD_NAME': card, 'CARD_DEADLINE_S': str(int(T0 + SETUP['seconds']))}
    cmd = ['runuser', '-u', 'card', '--', 'env', '-i', *[f'{k}={v}' for k, v in env.items()], 'node', f'{HOME}/run/card-machine.ts', f'{HOME}/run/plan.json', f'{HOME}/work', OUT]
    raise SystemExit(subprocess.run(cmd, cwd=f'{HOME}/work').returncode)


if __name__ == '__main__':
    main()
