"""Representative private assessment intake on actual loopback. No academic content."""
import io, shutil, subprocess, sys, tempfile
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject, DictionaryObject
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
def pdf(color,content):
    w=PdfWriter();p=w.add_blank_page(width=200,height=200);font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')});p[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):w._add_object(font)})});s=DecodedStreamObject();s.set_data((color+' rg 0 0 200 200 re f 0 0 0 rg BT /F1 9 Tf 10 170 Td ('+content+') Tj ET').encode());p[NameObject('/Contents')]=w._add_object(s);out=io.BytesIO();w.write(out);return out.getvalue()
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    root=Path(temp);shutil.copytree(ROOT/'engine',root/'engine')
    proc=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),'--intake','--root',temp,'--port','0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    try:
        url=proc.stdout.readline().strip();assert url.startswith('http://127.0.0.1:');origin=url.split('/engine/')[0];context=browser.new_context();errors=[];external=[]
        def restrict(route):
            if route.request.url.startswith((origin+'/','blob:','data:')):route.continue_()
            else:external.append(route.request.url);route.abort()
        context.route('**/*',restrict);page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url)
        intake=page.locator('[data-course-intake]');intake.get_by_label('عنوان دوره جدید').fill('Private assessment fixture')
        intake.get_by_label('فایل‌های دوره جدید').set_input_files([dict(name=n,mimeType='application/pdf',buffer=pdf(color,content)) for n,color,content in [('slides-original.pdf','1 0 0','Fixture slide witness'),('Midterm-2024.pdf','0 1 0','Fixture question A B Unkeyed fixture'),('Midterm-2024-solutions.pdf','0 0 1','Answer B')]])
        expect(intake.get_by_label('نوع منبع Midterm-2024.pdf',exact=True)).to_have_value('exam');expect(intake.get_by_label('نوع منبع Midterm-2024-solutions.pdf',exact=True)).to_have_value('solution')
        intake.get_by_label('پاسخنامه مرتبط Midterm-2024.pdf',exact=True).select_option(label='Midterm-2024-solutions.pdf')
        intake.get_by_role('button',name='افزودن سؤال',exact=True).click();q=intake.locator('[data-private-question]').first
        q.get_by_label('سند صورت سؤال').select_option(label='Midterm-2024.pdf');q.get_by_label('صفحه صورت سؤال').fill('1');q.get_by_role('button',name='خواندن متن صفحه صورت سؤال').click();expect(q.locator('[data-source-page-text]').filter(has_text='Fixture question')).to_be_visible(timeout=10000);q.get_by_label('شماره سؤال یا زیرسؤال').fill('2(b)');q.get_by_label('نوع سؤال واردشده').select_option('mcq');q.get_by_label('متن اصلی انگلیسی').fill('Fixture question');q.get_by_label('گزینه‌های اصلی، هر گزینه یک خط').fill('A\nB');q.get_by_label('ترجمه فارسی',exact=True).fill('سؤال نماینده');q.get_by_label('گزینه‌های فارسی، هر گزینه یک خط').fill('ب\nالف');q.get_by_label('صورت و گزینه‌ها با PDF مقابله شدند').check();q.get_by_label('ترجمه و گزینه‌های فارسی بازبینی شدند').check()
        q.get_by_role('button',name='افزودن شاهد درس').click();q.get_by_label('اسلاید شاهد',exact=True).select_option(label='slides-original.pdf');q.get_by_label('صفحه اسلاید شاهد').fill('1');q.get_by_label('ارتباط سؤال با اسلاید مقابله شد').check()
        q.get_by_label('صفحه پاسخنامه').fill('1');q.get_by_role('button',name='خواندن متن صفحه پاسخنامه').click();expect(q.locator('[data-source-page-text]').filter(has_text='Answer B')).to_be_visible(timeout=10000);q.get_by_label('شماره سؤال در پاسخنامه').fill('2(b)');q.get_by_label('متن یا عبارت اصلی پاسخنامه').fill('Answer B');q.get_by_label('شماره گزینه درست انگلیسی (۱ به بالا)').fill('2');q.get_by_label('شماره گزینه درست فارسی (۱ به بالا)').fill('1');q.get_by_label('پاسخ و کلید واردشده با پاسخنامه مقابله شدند').check()
        intake.get_by_role('button',name='ثبت و بازکردن دوره').click();expect(intake.locator('[data-intake-status]')).to_contain_text('ثبت نشد',timeout=20000)
        q.get_by_role('button',name='خواندن متن صفحه شاهد').click();expect(q.locator('[data-source-page-text]').filter(has_text='Fixture slide witness')).to_be_visible(timeout=10000);q.get_by_label('عبارت شاهد از اسلاید').fill('Fixture slide witness');q.get_by_label('ارتباط سؤال با اسلاید مقابله شد').check()
        intake.get_by_role('button',name='افزودن سؤال',exact=True).click();pending=intake.locator('[data-private-question]').nth(1);pending.get_by_label('سند صورت سؤال').select_option(label='Midterm-2024.pdf');pending.get_by_label('صفحه صورت سؤال').fill('1');pending.get_by_label('شماره سؤال یا زیرسؤال').fill('3');pending.get_by_label('متن اصلی انگلیسی').fill('Unkeyed fixture');pending.get_by_label('ترجمه فارسی',exact=True).fill('بدون کلید');pending.get_by_label('صورت و گزینه‌ها با PDF مقابله شدند').check();pending.get_by_label('ترجمه و گزینه‌های فارسی بازبینی شدند').check()
        intake.get_by_role('button',name='ثبت و بازکردن دوره').click();page.wait_for_url('**/*local=1*',timeout=20000)
        page.locator('nav a').filter(has_text='Midterm-2024.pdf').click();panel=page.locator('[data-assessment-panel]');expect(panel.locator('[data-question]')).to_have_count(2);card=panel.locator('[data-question]').first;expect(card).to_contain_text('2(b)');expect(card).to_contain_text('p 1');fa=card.locator('.fa');en=card.locator('.en');assert fa.get_attribute('dir')=='rtl' and en.get_attribute('dir')=='ltr';en.get_by_role('button',name='B',exact=True).click();fa.get_by_role('button',name='ب',exact=True).click();en.get_by_role('button',name='Solution').click();expect(en.locator('[data-grade]')).to_have_text('Correct');expect(fa.locator('.assessment-answer')).not_to_be_visible();fa.get_by_role('button',name='جواب').click();expect(fa.locator('[data-grade]')).to_have_text('درست');expect(panel.locator('[data-question]').nth(1).get_by_role('button',name='Solution')).to_be_disabled()
        for mode,color in [('original',[0,255,0]),('solution',[0,0,255])]:
            panel.locator('[data-mode='+mode+']').click();canvas=panel.locator('canvas');expect(canvas).to_have_attribute('data-rendered-page','1');assert canvas.evaluate('c=>Array.from(c.getContext("2d").getImageData(c.width>>1,c.height>>1,1,1).data).slice(0,3)')==color
        page.locator('nav a[data-lesson-entry]').click();expect(panel.locator('[data-question]')).to_have_count(1);expect(panel.locator('[data-question]')).to_contain_text('Fixture question')
        page.reload();expect(panel.locator('[data-question]')).to_have_count(1);expect(panel.locator('.en').get_by_role('button',name='B',exact=True)).to_have_attribute('aria-pressed','true')
        page.locator('nav a').filter(has_text='داشبورد').click();review=page.locator('[data-question-review]');review.locator('summary').click();expect(review.locator('[data-private-question]')).to_have_count(2);expect(review.locator('[data-private-question]').first.get_by_label('ترجمه فارسی',exact=True)).to_have_value('سؤال نماینده')
        second=review.locator('[data-private-question]').nth(1);second.get_by_label('ترجمه فارسی',exact=True).fill('ترجمه بازبینی دوم');second.get_by_label('ترجمه و گزینه‌های فارسی بازبینی شدند').check();
        with page.expect_navigation():review.get_by_role('button',name='ذخیره بازبینی بانک').click()
        expect(page.locator('[data-question-review] summary')).to_be_visible();page.locator('nav a').filter(has_text='Midterm-2024.pdf').click();expect(panel.locator('[data-question]').nth(1)).to_contain_text('ترجمه بازبینی دوم')
        page.get_by_role('button',name='خروج کامل از UNI').click();expect(page.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد');assert proc.wait(timeout=5)==0;assert not errors,errors;assert not external,external
    finally:
        browser.close()
        if proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('Private assessment HTTP: original filenames, missing witness rejection, bilingual independent grading, unkeyed question, both actual PDF pixels, lesson link, review/reload and exit passed.')
