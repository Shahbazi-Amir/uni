"""M01 browser integration using local route fixtures, no network/educational sources."""
from pathlib import Path
import io, json, shutil
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfWriter

ROOT=Path(__file__).resolve().parents[1]
writer=PdfWriter();writer.add_blank_page(width=200,height=200);writer.add_blank_page(width=200,height=200)
buf=io.BytesIO();writer.write(buf);pdf=buf.getvalue()
origin='https://uni.test'
source=lambda sid,kind,**extra: dict(id=sid,kind=kind,title=sid,institution='fixture',url='https://example.invalid/'+sid+'.pdf',reviewStatus='verified',publicationStatus='approved',rightsEvidence='fixture',assetPath='public-assets/'+sid+'.pdf',**extra)
sources=[source('slide','slide'),source('missing','notes'),dict(source('link','notes'),publicationStatus='link_only'),dict(source('private','notes'),publicationStatus='prohibited'),source('other','slide')]
manifest=dict(schemaVersion=1,id='fixture-a',title=dict(fa='fixture',en='fixture'),status='draft',syllabus=[],lessons=[dict(id='first',title=dict(fa='first',en='first'),sourceIds=['slide','missing','link','private']),dict(id='second',title=dict(fa='second',en='second'),sourceIds=['other'])],sourceRegistry='sources/registry.json',languages=['fa','en'])
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page();errors=[];requests=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_content('<div id="app"></div>')
    code='\n'.join((ROOT/'engine'/f).read_text(encoding='utf-8') for f in ['core/shell.mjs','media/pdf-panel.mjs'])
    page.add_script_tag(type='module',content=code+'''
window.revoked=[];window.requests=[];
window.start=(course,bytes)=>{
 const env={inspectPdf:async()=>2,URL:{createObjectURL:b=>URL.createObjectURL(b),revokeObjectURL:u=>{revoked.push(u);URL.revokeObjectURL(u)}},fetch:async u=>{requests.push(u);return u.endsWith('/slide.pdf')?new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf'}}):new Response('missing',{status:404})}};
 let panel;mountShell(document.querySelector('#app'),course,window,(root,view)=>{panel?.dispose();panel=renderPdfPanel(root,view,course,'https://uni.test/courses/fixture-a/',env);});
};
''')
    page.wait_for_function('typeof window.start === "function"')
    page.evaluate('args=>start(...args)',[dict(manifest=manifest,sources=sources),list(pdf)])
    page.locator('nav a').filter(has_text='first').click()
    panel=page.locator('[data-pdf-panel]');selector=panel.locator('select');status=panel.get_by_role('status');frame=panel.locator('iframe')
    expect(selector.locator('option')).to_have_count(4)
    expect(frame).to_have_count(1)
    first=frame.get_attribute('src').split('#')[0]
    assert first.startswith('blob:')
    assert page.evaluate('async u => (await (await fetch(u)).blob()).type',first)=='application/pdf'
    selector.select_option('missing');expect(status).to_contain_text('ناموفق');expect(frame).to_have_count(0)
    assert first in page.evaluate('revoked')
    selector.select_option('link');expect(panel.get_by_role('link',name='باز کردن منبع اصلی')).to_have_attribute('href','https://example.invalid/link.pdf');expect(frame).to_have_count(0)
    selector.select_option('private');expect(panel.get_by_role('link',name='باز کردن منبع اصلی')).to_have_count(0)
    inp=panel.locator('input[type=file]');inp.set_input_files(dict(name='fake.pdf',mimeType='application/pdf',buffer=b'not pdf'));expect(status).to_contain_text('معتبر نیست')
    inp.set_input_files(dict(name='fixture.pdf',mimeType='application/pdf',buffer=pdf));expect(frame).to_have_count(1)
    panel.get_by_label('شماره صفحه PDF').fill('999');panel.get_by_role('button',name='رفتن به صفحه').click();expect(status).to_contain_text('شماره صفحه معتبر نیست');assert frame.get_attribute('src').endswith('#page=1')
    local=frame.get_attribute('src').split('#')[0]
    assert page.evaluate('async u => (await (await fetch(u)).arrayBuffer()).byteLength',local)==len(pdf)
    page.locator('nav a').filter(has_text='second').click();expect(panel.locator('select option')).to_have_count(1);expect(frame).to_have_count(0)
    assert local in page.evaluate('revoked')
    page.locator('nav a').filter(has_text='داشبورد').click();expect(panel).to_have_count(0)
    assert not errors,errors
    assert all(url.startswith(origin) for url in page.evaluate('requests'))
    browser.close()
print('M01 Chromium: shell component, injected asset reader; PDF bytes, missing asset, link-only/private policy, local file, invalid PDF, navigation and URL cleanup passed.')
