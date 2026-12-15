"""A02 component test: technical fixtures only, no educational content or network."""
from pathlib import Path
import io, shutil
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfWriter
ROOT=Path(__file__).resolve().parents[1]
writer=PdfWriter();writer.add_blank_page(width=200,height=200);buf=io.BytesIO();writer.write(buf)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    html=(ROOT/'engine/core/preview.html').read_text().replace('<script type="module" src="./preview.mjs"></script>','');page.set_content(html)
    code='\n'.join((ROOT/'engine'/f).read_text() for f in ['core/manifest.mjs','core/course-loader.mjs','core/shell.mjs','media/pdf-panel.mjs','assessment/question-bank.mjs','assessment/assessment-panel.mjs']).replace("import {pdfAccess,assertPdf} from '../media/pdf-panel.mjs';",'').replace('import {validateManifest} from "./manifest.mjs";','').replace("import {validateManifest} from '../core/manifest.mjs';",'').replace("import {validateSourceRegistry,validateSourceLinks} from '../core/course-loader.mjs';",'')
    page.add_script_tag(type='module',content=code+'''
const s=(id,kind)=>({id,kind,title:id,institution:'fixture',year:2026,term:'fixture',reviewStatus:'verified',publicationStatus:'approved',rightsEvidence:'fixture',url:'https://example.invalid/'+id});
const course={manifest:{schemaVersion:1,sourceRegistry:'sources/registry.json',languages:['fa','en'],syllabus:[],id:'fixture',title:{fa:'fixture',en:'fixture'},status:'draft',lessons:[{id:'lesson',title:{fa:'lesson',en:'lesson'},sourceIds:['slide']}],assessments:[{id:'exam-1',kind:'exam',sourceId:'exam',questionIds:['q1','q2']},{id:'empty',kind:'exercise',sourceId:'exercise',questionIds:[]}]},sources:[s('exam','exam'),{...s('exercise','exercise'),publicationStatus:'pending'},s('answer','solution'),s('slide','slide')]};
const q={id:'q1',type:'fixture',lessonIds:['lesson'],lessonEvidence:[{lessonId:'lesson',sourceId:'slide',locator:{page:1}}],sourceId:'exam',publicationStatus:'approved',locator:{page:1,question:2},points:3,original:{language:'en',text:'<img src=x> fixture',options:['A','B'],figures:[]},translation:{language:'fa',text:'fixture-fa',options:['الف'],reviewStatus:'verified'},officialSolution:{status:'verified',sourceId:'answer',locator:{page:2},text:'English answer',translation:'Persian answer'},educationalExplanation:{text:'explanation',origin:'fixture',reviewStatus:'verified'}};
const hidden={...q,id:'q2',locator:{page:1,question:3},lessonIds:[],lessonEvidence:[],publicationStatus:'pending',original:{...q.original,text:'hidden fixture'}};
const bank=createQuestionBank(course,[q,hidden]);
window.revoked=[];const env={URL:{createObjectURL:b=>URL.createObjectURL(b),revokeObjectURL:u=>{revoked.push(u);URL.revokeObjectURL(u)}},fetch:async()=>{throw Error('unexpected network')}};
let panel;mountShell(document.querySelector('#app'),course,window,(root,view)=>{panel?.dispose();panel=renderAssessment(root,view,course,bank,'https://uni.test/courses/fixture/',env);});
''')
    page.locator('nav a').filter(has_text='exam').click()
    panel=page.locator('[data-assessment-panel]');expect(panel.locator('[data-question-count]')).to_contain_text('2');expect(panel.locator('[data-question]')).to_have_count(1)
    expect(panel.locator('[data-mode=original]')).to_be_enabled();expect(panel.locator('[data-mode=solution]')).to_be_enabled();expect(panel.locator('[data-mode=bilingual]')).to_have_attribute('aria-pressed','true')
    fa=panel.locator('.assessment-language.fa');en=panel.locator('.assessment-language.en');assert fa.bounding_box()['x']>en.bounding_box()['x'];assert fa.evaluate('e=>getComputedStyle(e).textAlign')=='right';assert en.evaluate('e=>getComputedStyle(e).textAlign')=='left'
    expect(en).to_contain_text('<img src=x> fixture');assert panel.locator('img').count()==0;assert 'hidden fixture' not in panel.inner_text()
    fa.get_by_role('button',name='جواب').click();expect(fa.locator('.assessment-answer')).to_be_visible();expect(en.locator('.assessment-answer')).not_to_be_visible()
    en.get_by_role('button',name='Solution').click();fa.get_by_role('button',name='جواب').click();expect(en.locator('.assessment-answer')).to_be_visible();expect(fa.locator('.assessment-answer')).not_to_be_visible()
    expect(panel.locator('details summary')).to_have_text('توضیح آموزشی (غیررسمی)');assert panel.locator('iframe').count()==0
    panel.locator('[data-mode=original]').click();expect(panel.get_by_role('link',name='باز کردن منبع اصلی')).to_have_attribute('href','https://example.invalid/exam');panel.locator('[data-mode=bilingual]').click()
    original=panel.get_by_label('معرفی PDF صورت سؤال');solution=panel.get_by_label('معرفی PDF پاسخ‌نامه');original.set_input_files(dict(name='fake.pdf',mimeType='application/pdf',buffer=b'bad'));expect(panel.get_by_text('فایل PDF معتبر نیست.')).to_be_visible();expect(panel.locator('[data-mode=original]')).to_be_enabled()
    original.set_input_files(dict(name='fixture.pdf',mimeType='application/pdf',buffer=buf.getvalue()));expect(panel.locator('iframe')).to_have_count(1);expect(panel.locator('[data-mode=original]')).to_have_attribute('aria-pressed','true');url=panel.locator('iframe').get_attribute('src')
    solution.set_input_files(dict(name='solution.pdf',mimeType='application/pdf',buffer=buf.getvalue()));expect(panel.locator('[data-mode=solution]')).to_have_attribute('aria-pressed','true');expect(panel.locator('iframe')).to_have_count(1);assert url in page.evaluate('revoked')
    page.locator('nav a').filter(has_text='lesson').click();expect(panel.locator('[data-question]')).to_have_count(1);expect(panel.locator('[data-mode]')).to_have_count(0);assert panel.locator('iframe').count()==0
    page.locator('nav a').filter(has_text='exercise').click();expect(panel.locator('[data-mode=bilingual]')).to_be_disabled();expect(panel.locator('[data-mode=original]')).to_be_disabled();expect(panel.locator('[data-mode=solution]')).to_be_disabled();expect(panel.locator('[data-question]')).to_have_count(0)
    assert not errors,errors
    browser.close()
print('A02 Chromium: three modes, local PDF validation/cleanup, two languages/independent answers, safe text, private filtering, shared lesson cards, empty exercise passed.')
