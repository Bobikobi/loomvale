# The first thing that runs on the rented machine (`pnpm remote card`, card.ts): card.ts writes FILES (name -> base64) and SETUP above this line
# and the rental tool uploads the whole as one script. As root it sets up the card, node, a browser and a clone of the public repository; the work
# itself runs as an ordinary user (card-machine.ts), so a test that needs a file it may not read finds one. Results: /root/out.
import base64, os, subprocess, threading, time

T0 = time.time()
HOME, OUT = '/home/card', '/root/out'
failed = []


def sh(name, script):
    began = time.time()
    r = subprocess.run(['bash', '-c', 'set -e\n' + script], capture_output=True, text=True, timeout=600)
    open(f'{OUT}/setup-{name}.log', 'w').write(r.stdout + r.stderr)
    print(f'set-up {name}: exit {r.returncode} in {time.time() - began:.0f} s', flush=True)
    if r.returncode:
        failed.append(name)
        print((r.stdout + r.stderr)[-1500:], flush=True)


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
printf '#!/bin/bash\\nexec google-chrome --ignore-gpu-blocklist --enable-gpu --enable-features=Vulkan --disable-vulkan-surface "$@"\\n' > /usr/local/bin/chrome-card; chmod +x /usr/local/bin/chrome-card'''
USER = f'''id card >/dev/null 2>&1 || useradd -m -d {HOME} -s /bin/bash card
chmod 711 /root; mkdir -p {HOME}/work {HOME}/run; chown -R card {OUT} {HOME}'''
CLONE = f'runuser -u card -- git clone -q https://github.com/%(repo)s.git {HOME}/work/repo'


def main():
    os.makedirs(OUT, exist_ok=True)
    sh('user', USER)
    threads = [threading.Thread(target=sh, args=a) for a in (('driver', DRIVER), ('node', NODE % SETUP), ('chrome', CHROME), ('clone', CLONE % SETUP))]
    [t.start() for t in threads]
    [t.join() for t in threads]
    if failed:
        print('the machine could not be set up:', ', '.join(failed), flush=True)
        raise SystemExit(90)
    for name, data in FILES.items():
        open(f'{HOME}/run/{name}', 'wb').write(base64.b64decode(data))
    card = subprocess.run(['nvidia-smi', '--query-gpu=name,driver_version', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
    env = {'HOME': HOME, 'PATH': '/usr/local/bin:/usr/bin:/bin', 'E2E_GPU': '1', 'CHROME_BIN': '/usr/local/bin/chrome-card', 'PAINTED_REQUIRED': '1',
           'TEST_WORKERS': '8', 'CARD_NAME': card, 'CARD_DEADLINE_S': str(int(T0 + SETUP['seconds']))}
    cmd = ['runuser', '-u', 'card', '--', 'env', '-i', *[f'{k}={v}' for k, v in env.items()], 'node', f'{HOME}/run/card-machine.ts', f'{HOME}/run/plan.json', f'{HOME}/work', OUT]
    raise SystemExit(subprocess.run(cmd, cwd=f'{HOME}/work').returncode)


main()
