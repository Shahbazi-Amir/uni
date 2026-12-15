"""Unified owner review using real frozen HTML; all uploaded media and new questions are synthetic fixtures."""
import io,json,shutil,subprocess,sys,tempfile,urllib.request
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject,NameObject
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
def pdf(colors):
    w=PdfWriter()
    for color in colors:
        p=w.add_blank_page(width=200,height=200);stream=DecodedStreamObject();stream.set_data((color+' rg 0 0 200 200 re f').encode());p[NameObject('/Contents')]=w._add_object(stream)
    b=io.BytesIO();w.write(b);return b.getvalue()
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    root=Path(temp);shutil.copytree(ROOT/'engine',root/'engine');shutil.copytree(ROOT/'scripts',root/'scripts');html=root/'courses/machine-learning/index.html';html.parent.mkdir(parents=True);shutil.copyfile(ROOT/'courses/machine-learning/index.html',html);original=html.read_bytes()
    proc=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),'--review','--root',temp,'--port','0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    errors=[];external=[];contexts=[]
    try:
        url=proc.stdout.readline().strip();assert url.startswith('http://127.0.0.1:'),(url,proc.poll());origin=url.split('/engine/')[0]
        def get(path):
            with urllib.request.urlopen(origin+path,timeout=5) as r:return json.load(r)
        prefix='/courses/machine-learning/';manifest=get(prefix+'course.json');sources=get(prefix+'sources/registry.json');questions=get(prefix+'questions/registry.json');report=get(prefix+'review.json')
        assert len(questions)==116 and len(sources)==156 and len(manifest['lessons'])==13 and len(manifest['assessments'])==15 and report['references']==200 and report['excludedRetained']==5
        assert all(q['publicationStatus']=='pending' and q['translation']['reviewStatus']=='pending' and q['officialSolution']['status']=='not_verified' for q in questions)
        assert all(s['reviewStatus']=='pending' and s['publicationStatus']=='pending' for s in sources)
        def newpage():
            c=browser.new_context(accept_downloads=True);contexts.append(c)
            def restrict(route):
                if route.request.url.startswith((origin+'/','blob:','data:')):route.continue_()
                else:external.append(route.request.url);route.abort()
            c.route('**/*',restrict);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url);expect(p.locator('[data-course-intake]')).to_be_visible();return p
        def dashboard(p):
            p.locator('nav a').filter(has_text='داشبورد').click();expect(p.locator('nav a[aria-current=page]')).to_contain_text('داشبورد')
        def choose_ml(p):
            p.get_by_role('link',name='یادگیری ماشین — بانک مهاجرت‌یافته برای بازبینی').click();expect(p.locator('[data-count=lessons]')).to_have_text('13')
        def download(p):
            with p.expect_download() as info:p.get_by_role('button',name='دریافت پشتیبان کامل فراداده').click()
            return info.value.path().read_bytes()
        def restore(p,raw,missing,conflict=False):
            panel=p.locator('[data-course-transfer]');panel.get_by_label('انتخاب پشتیبان کامل دوره').set_input_files({'name':'course-transfer.json','mimeType':'application/json','buffer':raw})
            panel.get_by_role('button',name='بررسی پشتیبان کامل').click();expect(panel.locator('[data-transfer-status]')).to_contain_text('تعارض: '+('1' if conflict else '0'),timeout=20000)
            if conflict:
                panel.get_by_label('تأیید انتقال کامل').check();expect(panel.get_by_role('button',name='بازیابی کامل بدون بازنویسی')).to_be_disabled();return
            expect(panel.locator('[data-transfer-status]')).to_contain_text('فایل نیازمند اتصال مجدد: '+str(missing));panel.get_by_label('تأیید انتقال کامل').check()
            with p.expect_navigation():panel.get_by_role('button',name='بازیابی کامل بدون بازنویسی').click()
        def attach(p,filename,data,sid,ok=True):
            panel=p.locator('[data-media-import]');panel.get_by_label('معرفی چند فایل محلی').set_input_files({'name':filename,'mimeType':'application/pdf','buffer':data});row=panel.locator('article').filter(has_text=filename);row.get_by_label('نقش فایل '+filename).select_option(sid);row.get_by_role('button',name='ثبت این فایل در مرورگر').click();expect(row).to_contain_text('فایل ثبت شد' if ok else 'File differs from backed-up original',timeout=20000)
        page=newpage();choose_ml(page);review=page.locator('[data-ml-review]');expect(review.locator('[data-ml-question]')).to_have_count(116);assert review.locator('[data-ml-question]').evaluate_all('xs=>xs.map(x=>x.dataset.mlQuestion)')==[q['id'] for q in questions]
        assert page.locator('[data-nav-group=exam] .nav-items a').count()==6 and page.locator('[data-nav-group=exercise] .nav-items a').count()==2
        q=questions[0];card=review.locator('[data-ml-question]').first;assert card.locator('.en p').first.text_content()==q['original']['text'];assert card.locator('.fa p').first.text_content()==q['translation']['text'];expect(card).to_contain_text('not_verified')
        card.get_by_label('وضعیت بازبینی '+q['id']).select_option('needs-evidence');card.get_by_label('یادداشت بازبینی '+q['id']).fill('Fixture review note');card.get_by_role('button',name='ثبت بازبینی خصوصی').click();expect(card).to_contain_text('بازبینی ثبت شد')
        # Import actual-ID legacy activity through the existing UI, without inventing question revision.
        old={'status':{str(manifest['lessons'][0]['legacyId']):'done'},'notes':{str(manifest['lessons'][0]['legacyId']):'Fixture legacy note'}}
        old_panel=page.locator('[data-backup-panel]');old_panel.get_by_label('انتخاب فایل پشتیبان').set_input_files({'name':'old.json','mimeType':'application/json','buffer':json.dumps(old).encode()});old_panel.get_by_role('button',name='بررسی فایل بدون انتقال').click();expect(old_panel.locator('[data-backup-report]')).to_contain_text('درس: 1');old_panel.get_by_label('پشتیبان فعلی را نگه داشته‌ام و تب‌های دیگر را بسته‌ام').check();old_panel.get_by_role('button',name='انتقال بدون بازنویسی').click();expect(old_panel.locator('[role=status]')).to_contain_text('انتقال انجام شد')
        lesson=next(l for l in manifest['lessons'] if any(s['id'] in l['sourceIds'] and s['kind']=='slide' for s in sources));slide=next(s for s in sources if s['id'] in lesson['sourceIds'] and s['kind']=='slide');filename=slide['legacy']['path'].replace('\\','/').split('/')[-1];data=pdf(['1 0 0','0 1 0'])
        attach(page,filename,data,slide['id']);page.locator('nav a[data-lesson-entry]').filter(has=page.locator('span.en',has_text=lesson['title']['en'])).click();pdfpanel=page.locator('[data-pdf-panel]');pdfpanel.get_by_label('انتخاب سند').select_option(slide['id']);expect(pdfpanel.locator('canvas')).to_have_attribute('data-rendered-page','1');pdfpanel.get_by_role('button',name='صفحه بعد').click();expect(pdfpanel.locator('canvas')).to_have_attribute('data-rendered-page','2')
        assert pdfpanel.locator('canvas').evaluate('c=>Array.from(c.getContext("2d").getImageData(c.width>>1,c.height>>1,1,1).data).slice(0,3)')==[0,255,0]
        dashboard(page);raw=download(page);b=json.loads(raw);assert b['record']['questions']==questions and b['record']['sources']==sources and b['record']['manifest']==manifest;assert b['files'][0]['sourceId']==slide['id'];assert any(e['key']=='uni:media:v1:machine-learning' for e in b['activity']['entries'])
        # Restore in an isolated profile, verify missing binding, reject altered bytes, reattach exact original.
        other=newpage();restore(other,raw,1);expect(other.locator('[data-ml-review] [data-ml-question]')).to_have_count(116);expect(other.locator('[data-ml-review] [data-ml-question]').first.get_by_label('یادداشت بازبینی '+q['id'])).to_have_value('Fixture review note')
        expect(other.locator('[data-media-import]')).to_contain_text('نیاز به اتصال مجدد: '+filename)
        attach(other,filename,pdf(['0 0 1']),slide['id'],False);expect(other.locator('[data-media-import]')).to_contain_text('نیاز به اتصال مجدد: '+filename)
        attach(other,filename,data,slide['id']);other.locator('nav a[data-lesson-entry]').filter(has=other.locator('span.en',has_text=lesson['title']['en'])).click();expect(other.locator('[data-pdf-panel] canvas')).to_have_attribute('data-rendered-page','2')
        expect(other.locator('#study-note')).to_have_value('Fixture legacy note') if lesson['id']==manifest['lessons'][0]['id'] else None
        dashboard(other);other.locator('[data-ml-review] [data-ml-question]').first.get_by_label('یادداشت بازبینی '+q['id']).fill('Different local review');other.locator('[data-ml-review] [data-ml-question]').first.get_by_role('button',name='ثبت بازبینی خصوصی').click();restore(other,raw,0,True)
        expect(other.locator('[data-ml-review] [data-ml-question]').first.get_by_label('یادداشت بازبینی '+q['id'])).to_have_value('Different local review')
        # Private bank, reviewed metadata, file association, and lesson link transfer through the same intake.
        page.goto(url);intake=page.locator('[data-course-intake]');intake.get_by_label('عنوان دوره جدید').fill('Private transfer fixture')
        slide_data=pdf(['1 0 0']);exam_data=pdf(['0 1 0'])
        intake.get_by_label('فایل‌های دوره جدید').set_input_files([{'name':'slides-original.pdf','mimeType':'application/pdf','buffer':slide_data},{'name':'Midterm.pdf','mimeType':'application/pdf','buffer':exam_data}])
        intake.get_by_role('button',name='افزودن سؤال',exact=True).click();editor=intake.locator('[data-private-question]').first;editor.get_by_label('سند صورت سؤال').select_option(label='Midterm.pdf');editor.get_by_label('صفحه صورت سؤال').fill('1');editor.get_by_label('شماره سؤال یا زیرسؤال').fill('1');editor.get_by_label('متن اصلی انگلیسی').fill('Fixture question');editor.get_by_label('ترجمه فارسی',exact=True).fill('ترجمه نماینده');editor.get_by_label('صورت و گزینه‌ها با PDF مقابله شدند').check();editor.get_by_label('ترجمه و گزینه‌های فارسی بازبینی شدند').check();editor.get_by_role('button',name='افزودن شاهد درس').click();editor.get_by_label('اسلاید شاهد',exact=True).select_option(label='slides-original.pdf');editor.get_by_label('صفحه اسلاید شاهد').fill('1');editor.get_by_label('عبارت شاهد از اسلاید').fill('Fixture evidence');editor.get_by_label('ارتباط سؤال با اسلاید مقابله شد').check()
        intake.get_by_role('button',name='ثبت و بازکردن دوره').click();page.wait_for_url('**/*local=1*',timeout=20000);private_raw=download(page);private=json.loads(private_raw);assert len(private['record']['questions'])==1 and len(private['files'])==2
        third=newpage();restore(third,private_raw,2);expect(third.locator('[data-question-review] summary')).to_be_visible();third.locator('[data-question-review] summary').click();expect(third.locator('[data-private-question]').first.get_by_label('ترجمه فارسی',exact=True)).to_have_value('ترجمه نماینده')
        ss=next(s for s in private['record']['sources'] if s['kind']=='slide');attach(third,'slides-original.pdf',slide_data,ss['id']);third.locator('nav a[data-lesson-entry]').click();expect(third.locator('[data-pdf-panel] canvas')).to_have_attribute('data-rendered-page','1');expect(third.locator('[data-assessment-panel] [data-question]')).to_have_count(1)
        third.get_by_role('button',name='خروج کامل از UNI').click();expect(third.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد');assert proc.wait(timeout=5)==0;assert html.read_bytes()==original and not (root/'local').exists();assert not errors,errors;assert not external,external
    finally:
        browser.close()
        if proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('Unified review HTTP: real ML 116 records/13 lessons/15 groups/200 references, pending review, legacy state, PDF pixels, complete metadata transfer, exact reattachment, conflict rejection, private bank and exit passed.')
