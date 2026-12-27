"""Build a single-file offline ledger from the tested v1.1.0 web files."""
from pathlib import Path
import base64, hashlib, re, sys
def once(s, a, b):
    if s.count(a) != 1:
        raise ValueError('Unexpected input in v1.1.0 template: '+a[:45])
    return s.replace(a,b)
def portable(d):
    load=lambda name: (d/name).read_text(encoding='utf-8-sig')
    encode=lambda data: base64.b64encode(data).decode('ascii')
    page=load('index.html')
    assert 'name="version" content="1.1.0"' in page
    logo='data:image/svg+xml;base64,'+encode((d/'logo.svg').read_bytes())
    page=once(page, 'href="logo.svg"', 'href="'+logo+'"')
    css=load('style.css')
    assert '</style' not in css.lower()
    page=once(page,'<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
    hashes=[]
    for name in ('ledger','bills','storage','app'):
        code=load('js/'+name+'.js')
        if name=='storage':
            code=once(code,"'multi-account-ledger-web-v1:'","'daily-ledger-portable-1'")
            # Retain the original portable envelope. Explicit erasure drops old fields.
            code=once(code,'const next={stamp:stamp+1,doc,token:Book.id()};','const next={...cache,stamp:stamp+1,doc,token:Book.id()};')
            code=once(code,'const next={doc:{...doc,epoch:Book.id()},token:',"const next={...(mode==='clear'?{}:cache),doc:{...doc,epoch:Book.id()},token:")
        if name=='app':
            code=once(code,"const LOGO_URL='logo.svg';","const LOGO_URL='"+logo+"';")
        assert '</script' not in code.lower()
        hashes.append("'sha256-"+encode(hashlib.sha256(code.encode('utf-8')).digest())+"'")
        page=once(page,'<script defer src="js/'+name+'.js"></script>','<script>'+code+'</script>')
    page=once(page,"script-src 'self';","script-src "+' '.join(hashes)+';')
    page=once(page,"style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;","style-src 'unsafe-inline'; img-src data: blob:;")
    assert "connect-src 'none'" in page and 'multi-account-ledger-web-v1:' not in page
    assert 'logo.svg' not in page and 'script defer' not in page and '<script src=' not in page
    assert len(re.findall(r'<script>(.*?)</script>',page,re.S))==4
    assert '\r' not in page and len(page.encode('utf-8'))<300000
    notice=load('LICENSE').strip()
    if '--' in notice or 'MIT License' not in notice:
        raise ValueError('Unexpected license text')
    page=once(page,'</body>','<!--\n'+notice+'\n-->\n</body>')
    return page.encode('utf-8')
if __name__=='__main__':
    value=portable(Path(sys.argv[1]))
    with Path(sys.argv[2]).open('xb') as target:
        target.write(value)
    print('Verified single file',len(value),hashlib.sha256(value).hexdigest())
