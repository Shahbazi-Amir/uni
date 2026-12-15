"""C04: real Chromium DOM interaction with injected storage (no network)."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    page = browser.new_page()
    page.set_content('<div id="app"></div>')
    code='\n'.join((ROOT/'engine/core'/f).read_text(encoding='utf-8') for f in ['shell.mjs','study-store.mjs','study-panel.mjs'])
    page.add_script_tag(type='module',content=code+'''
const mem = new Map();
let dispose;
window.updateStudyFromOtherView = id => { const key='uni:study:v1:'+id; const state=JSON.parse(mem.get(key)); state.entries[0].note='newer note'; mem.set(key,JSON.stringify(state)); };
window.mountCourse = id => {
  dispose?.();
  const manifest={id,title:{fa:id,en:id},status:'draft',lessons:[{id:'same',title:{fa:'same',en:'same'}}]};
  const store=createStudyStore({getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)},manifest);
  dispose=mountShell(document.querySelector('#app'),{manifest,sources:[]},window,(root,view)=>renderStudyPanel(root,view,store));
};
''')
    page.wait_for_function('typeof window.mountCourse === "function"')
    page.evaluate("mountCourse('fixture-a')")
    page.locator('nav a').filter(has_text='same').click()
    page.locator('#study-note').fill('<img src=x> یادداشت')
    page.locator('#study-status').select_option('complete')
    # Redundant hash events must not remount an unsaved study form.
    page.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")
    expect(page.locator('#study-note')).to_have_value('<img src=x> یادداشت')
    expect(page.locator('#study-status')).to_have_value('complete')
    study=page.locator('[data-study-panel]')
    study.get_by_role('button',name='ذخیره',exact=True).click()
    expect(study.get_by_role('status')).to_have_text('ذخیره شد.')
    page.locator('nav a').filter(has_text='داشبورد').click()
    expect(page.get_by_role('status').last).to_contain_text('1 از 1')
    page.evaluate("mountCourse('fixture-b')")
    page.locator('nav a').filter(has_text='same').click()
    expect(page.locator('#study-note')).to_have_value('')
    expect(page.locator('#study-status')).to_have_value('not-started')
    page.evaluate("mountCourse('fixture-a')")
    page.locator('nav a').filter(has_text='same').click()
    expect(page.locator('#study-note')).to_have_value('<img src=x> یادداشت')
    expect(page.locator('#study-status')).to_have_value('complete')
    assert page.locator('main img').count()==0
    page.locator('#study-note').fill('unsaved draft')
    page.evaluate("updateStudyFromOtherView('fixture-a')")
    study.get_by_role('button',name='ذخیره',exact=True).click()
    expect(study.get_by_role('status')).to_contain_text('دادهٔ قبلی بازنویسی نشد')
    expect(page.locator('#study-note')).to_have_value('unsaved draft')
    page.evaluate("mountCourse('fixture-a')")
    expect(page.locator('#study-note')).to_have_value('newer note')
    study.get_by_role('button',name='افزودن یادداشت').click();study.locator('[data-extra-notes] textarea').fill('<img> extra')
    study.get_by_role('button',name='ذخیره',exact=True).click();expect(study.get_by_role('status')).to_have_text('ذخیره شد.')
    page.locator('nav a').filter(has_text='داشبورد').click();expect(study.locator('[data-all-notes]')).to_contain_text('<img> extra');assert study.locator('img').count()==0
    study.get_by_label('جست‌وجوی یادداشت‌ها').fill('extra');expect(study.locator('[data-all-notes]')).not_to_contain_text('newer note')
    with page.expect_download() as info:study.get_by_role('button',name='دریافت همه یادداشت‌ها').click()
    exported=info.value.path().read_text(encoding='utf8');assert 'newer note' in exported and '<img> extra' in exported
    study.get_by_label('جست‌وجوی یادداشت‌ها').fill('');study.get_by_label('فیلتر درس یادداشت‌ها').select_option('same')
    study.get_by_label('محل یادداشت',exact=True).fill('page 8');study.get_by_label('متن یادداشت').fill('center draft');study.get_by_role('button',name='ثبت یادداشت مرکز').click()
    entry=study.locator('[data-all-notes] article').filter(has_text='center draft');expect(entry).to_contain_text('page 8');entry.get_by_role('button',name='ویرایش یادداشت').click();study.get_by_label('متن یادداشت').fill('center revised');study.get_by_role('button',name='ثبت یادداشت مرکز').click()
    page.evaluate("mountCourse('fixture-a')");expect(study.locator('[data-all-notes]')).to_contain_text('center revised');expect(study.locator('[data-all-notes]')).not_to_contain_text('center draft')
    browser.close()
print('C04 Chromium study panel: save, progress, course isolation, remount and safe text passed.')
