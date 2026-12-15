"""L02 backup acceptance on actual loopback; technical fixture only."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('http_fixture',ROOT/'tests/http-browser.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    root=Path(temp);shutil.copytree(ROOT/'engine',root/'engine')
    module.fixture(root,'machine-learning')
    course=root/'local/course-imports/courses/machine-learning'
    manifest=json.loads((course/'course.json').read_text());manifest['lessons'][0]['legacyId']=1
    (course/'course.json').write_text(json.dumps(manifest),encoding='utf8')
    questions=json.loads((course/'questions/registry.json').read_text())
    questions[0]['legacy']={'id':'q1','type':'descriptive','q':questions[0]['translation']['text'],'options':[],'formula':questions[0]['translation']['formula']}
    (course/'questions/registry.json').write_text(json.dumps(questions),encoding='utf8')
    old={'status':{'1':'done'},'notes':{'1':'legacy note'},'customQuestions':{'1':[{'id':'C1_1','type':'descriptive','q':'<img> personal','enQ':'personal en'}]},'descAnswers':{'q1':'old answer','C1_1':'private response'},'descSelfGrade':{'q1':'good'},'theme':'dark'}
    raw=json.dumps(old,ensure_ascii=False,indent=2)
    proc=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),'machine-learning','--root',temp,'--staged','--port','0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    try:
        url=proc.stdout.readline().strip();assert url.startswith('http://127.0.0.1:')
        contexts=[];external=[];errors=[]
        def newpage():
            c=browser.new_context(accept_downloads=True);contexts.append(c)
            def restrict(route):
                if route.request.url.startswith(url.split('/engine/')[0]+'/') or route.request.url.startswith(('blob:','data:')):route.continue_()
                else:external.append(route.request.url);route.abort()
            c.route('**/*',restrict)
            p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url);expect(p.locator('[data-backup-panel]')).to_be_visible();return p
        def choose(p,text):
            panel=p.locator('[data-backup-panel]')
            panel.get_by_label('انتخاب فایل پشتیبان').set_input_files({'name':'test.json','mimeType':'application/json','buffer':text.encode('utf8')})
            return panel
        def read_download(p,button):
            with p.expect_download() as info:p.get_by_role('button',name=button,exact=True).click()
            return info.value.path().read_text(encoding='utf8')
        page=newpage()
        panel=choose(page,raw)
        panel.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel.locator('[data-backup-report]')).to_contain_text('پاسخ قدیمی قابل انتقال: 0')
        assert page.evaluate('localStorage.length')==0
        panel.get_by_label('تأیید می‌کنم سؤال‌های فایل قدیمی با نسخهٔ پایهٔ ML یکسان هستند').check()
        panel.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel.locator('[data-backup-report]')).to_contain_text('پاسخ قدیمی قابل انتقال: 1')
        expect(panel.get_by_role('button',name='انتقال بدون بازنویسی')).to_be_disabled()
        panel.get_by_label('پشتیبان فعلی را نگه داشته‌ام و تب‌های دیگر را بسته‌ام').check()
        panel.get_by_role('button',name='انتقال بدون بازنویسی').click()
        expect(panel.locator('[role=status]')).to_contain_text('انتقال انجام شد')
        assert read_download(page,'دریافت فایل قدیمی محفوظ')==raw
        backup=read_download(page,'دریافت پشتیبان دوره')
        envelope=json.loads(backup);assert envelope['courseId']=='machine-learning' and len(envelope['entries'])==4
        page.locator('nav a').filter(has_text='same').click()
        expect(page.locator('#study-note')).to_have_value('legacy note')
        expect(page.locator('#study-status')).to_have_value('complete')
        expect(page.locator('[data-assessment-panel] .assessment-language.fa').get_by_label('پاسخ شخصی',exact=True)).to_have_value('old answer')
        expect(page.locator('[data-assessment-panel] .assessment-language.en').get_by_label('Your answer')).to_have_value('')
        expect(page.locator('[data-personal-panel]').get_by_label('پاسخ به سؤال شخصی')).to_have_value('private response')
        assert page.locator('[data-personal-panel] img').count()==0
        # Restore the downloaded current format in a separate clean browser context.
        other=newpage();panel2=choose(other,backup);panel2.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel2.locator('[data-backup-report]')).to_contain_text('رکورد جدید: 4')
        panel2.get_by_label('پشتیبان فعلی را نگه داشته‌ام و تب‌های دیگر را بسته‌ام').check()
        panel2.get_by_role('button',name='انتقال بدون بازنویسی').click()
        expect(panel2.locator('[role=status]')).to_contain_text('انتقال انجام شد')
        assert json.loads(read_download(other,'دریافت پشتیبان دوره'))==envelope
        panel2=choose(other,backup);panel2.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel2.locator('[data-backup-report]')).to_contain_text('یکسان: 4')
        other.locator('nav a').filter(has_text='same').click()
        other.locator('#study-note').fill('new note');study=other.locator('[data-study-panel]')
        study.get_by_role('button',name='ذخیره',exact=True).click()
        expect(study.get_by_role('status')).to_have_text('ذخیره شد.')
        assert other.evaluate("JSON.parse(localStorage.getItem('uni:study:v1:machine-learning')).entries[0].note")=='new note'
        other.locator('nav a').filter(has_text='داشبورد').click()
        panel2=choose(other,backup);panel2.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel2.locator('[data-backup-report]')).to_contain_text('تعارض: 1')
        panel2.get_by_label('پشتیبان فعلی را نگه داشته‌ام و تب‌های دیگر را بسته‌ام').check()
        expect(panel2.get_by_role('button',name='انتقال بدون بازنویسی')).to_be_disabled()
        other.locator('nav a').filter(has_text='same').click();expect(other.locator('#study-note')).to_have_value('new note')
        other.locator('nav a').filter(has_text='داشبورد').click()
        panel2=choose(other,json.dumps({**envelope,'courseId':'different'}));panel2.get_by_role('button',name='بررسی فایل بدون انتقال').click()
        expect(panel2.locator('[data-backup-report]')).to_contain_text('فایل نامعتبر')
        assert not errors,errors
        assert not external,external
        for c in contexts:c.close()
    finally:
        browser.close()
        if proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('L02 backup browser: legacy preview, explicit confirmation, raw archive download, independent response, clean-context restore, idempotency, conflicts and no external network passed.')
