"""C03 browser component test; requires Python Playwright and Chromium."""
from pathlib import Path
import os
import shutil
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

def fixture(cid, ids):
    return dict(manifest=dict(id=cid,title=dict(fa=cid,en=cid),status='draft',lessons=[dict(id=i,title=dict(fa='<script>' if i=='second' else i,en=i)) for i in ids]),sources=[])

with sync_playwright() as p:
    exe = os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
    browser = p.chromium.launch(executable_path=exe,headless=True,args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1440,'height':900})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    html=(ROOT/'engine/core/preview.html').read_text(encoding='utf-8').replace('<script type="module" src="./preview.mjs"></script>','')
    page.set_content(html)
    code=(ROOT/'engine/core/shell.mjs').read_text(encoding='utf-8')
    page.add_script_tag(type='module',content=code+'\nwindow.mountTest = mountShell;')
    page.wait_for_function('typeof window.mountTest === "function"')
    def mount(course):
        page.evaluate('course => { window.dispose?.(); window.dispose=window.mountTest(document.querySelector("#app"),course); }',course)
    mount(fixture('fixture-a',['same','second']))
    expect(page.locator('[data-count=lessons]')).to_have_text('2')
    assert page.locator('.sidebar').bounding_box()['x'] > page.locator('main').bounding_box()['x']
    page.locator('nav a').filter(has_text='second').click()
    expect(page.locator('main h2')).to_contain_text('second')
    expect(page.locator('main h2')).to_contain_text('<script>')
    assert page.locator('main script').count()==0
    expect(page.locator('nav a[aria-current=page]')).to_have_count(1)
    # Search is retained across navigation; active lesson remains visible.
    search=page.locator('[data-lesson-search]')
    search.fill('same');expect(page.locator('[data-lesson-entry]').filter(has_text='same')).to_be_visible()
    expect(page.locator('[data-lesson-entry]').filter(has_text='second')).to_be_visible()
    page.locator('nav a').filter(has_text='داشبورد').click()
    expect(page.locator('[data-lesson-entry]').filter(has_text='second')).not_to_be_visible()
    expect(page.locator('[data-lesson-search]')).to_have_value('same')
    page.locator('[data-lesson-search]').fill('no-match')
    expect(page.locator('[data-search-empty]')).to_be_visible()
    page.locator('[data-lesson-search]').fill('')
    page.locator('nav a').filter(has_text='second').click()
    # Group collapse remains through route changes unless the selected route belongs to it.
    page.locator('[data-nav-group=lesson] summary').click()
    expect(page.locator('[data-nav-group=lesson]')).not_to_have_attribute('open','')
    page.locator('nav a').filter(has_text='داشبورد').click()
    expect(page.locator('[data-nav-group=lesson]')).not_to_have_attribute('open','')
    page.locator('[data-nav-group=lesson] summary').click()
    page.locator('nav a').filter(has_text='second').click()
    # Wait for the new route's DOM before extending it: hashchange redraws main.
    expect(page.locator('main h2')).to_contain_text('second')
    expect(page.locator('nav a[aria-current=page]')).to_contain_text('second')
    # Real scroll to top on route change, with a tall temporary technical element.
    page.locator('main').evaluate("e=>e.style.minHeight='2500px'")
    assert page.evaluate('document.scrollingElement.scrollHeight > innerHeight + 800')
    page.evaluate('window.scrollTo(0,800)')
    page.wait_for_function('window.scrollY>0')
    # Keep the new route scrollable too, so removal of the tall main cannot fake a pass.
    page.add_style_tag(content='main { min-height: 2500px; }')
    assert page.evaluate('window.scrollY>0')
    page.locator('nav a').filter(has_text='same').click()
    expect(page.locator('main h2')).to_contain_text('same')
    page.wait_for_function('window.scrollY===0')
    assert page.evaluate('document.scrollingElement.scrollHeight > innerHeight + 800')
    page.go_back()
    expect(page.locator('main h2')).to_contain_text('second')
    page.locator('nav a').filter(has_text='داشبورد').click()
    page.locator('nav a').filter(has_text='second').click()
    page.go_back()
    expect(page.locator('[data-count=lessons]')).to_have_text('2')
    page.go_forward()
    expect(page.locator('main h2')).to_contain_text('second')
    mount(fixture('fixture-a',['same','second']))
    expect(page.locator('main h2')).to_contain_text('second')
    mount(fixture('fixture-b',['same']))
    expect(page.locator('[data-count=lessons]')).to_have_text('1')
    assert page.url.endswith('#/course/fixture-b')
    mount(fixture('empty',[]))
    expect(page.locator('[data-count=lessons]')).to_have_text('0')
    page.set_viewport_size({'width':390,'height':844})
    assert page.locator('main').bounding_box()['y'] >= page.locator('.sidebar').bounding_box()['height']
    assert not errors, errors
    browser.close()
print('C03 Chromium component checks passed: two independent courses, routing/history/remount, escape, empty, right sidebar, responsive layout.')
