"""Files that travel through the public repository, closed: only the holder of the private key opens them.

  python3 stories/seal.py close <public key .pem> <folder or file> <out>     (a random key per file, wrapped with RSA)
  python3 stories/seal.py public <private key> <out .pem> -
  python3 stories/seal.py open  <private key .pem | service account .json> <sealed file> <folder>
"""
import io, json, os, sys, tarfile
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

OAEP = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)


def close(pub, src, out):
    key = serialization.load_pem_public_key(open(pub, 'rb').read())
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode='w:gz') as t:
        t.add(src, arcname='.' if os.path.isdir(src) else os.path.basename(src))
    k, nonce = AESGCM.generate_key(256), os.urandom(12)
    wrapped = key.encrypt(k, OAEP)
    with open(out, 'wb') as f:
        f.write(len(wrapped).to_bytes(2, 'big') + wrapped + nonce + AESGCM(k).encrypt(nonce, buf.getvalue(), None))


def open_(priv, src, folder):
    raw = open(priv, 'rb').read()
    if raw.lstrip().startswith(b'{'):
        raw = json.loads(raw)['private_key'].encode()
    key = serialization.load_pem_private_key(raw, None)
    b = open(src, 'rb').read()
    n = int.from_bytes(b[:2], 'big')
    k = key.decrypt(b[2:2 + n], OAEP)
    data = AESGCM(k).decrypt(b[2 + n:14 + n], b[14 + n:], None)
    os.makedirs(folder, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as t:
        t.extractall(folder, filter='data')


def public(priv, out, _):
    raw = open(priv, 'rb').read()
    raw = json.loads(raw)['private_key'].encode() if raw.lstrip().startswith(b'{') else raw
    key = serialization.load_pem_private_key(raw, None).public_key()
    open(out, 'wb').write(key.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))


if __name__ == '__main__':
    what, a, b, c = sys.argv[1:5]
    {'close': close, 'open': open_, 'public': public}[what](a, b, c)
