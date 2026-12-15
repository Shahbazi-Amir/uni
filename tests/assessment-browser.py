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
    code=code.replace("import {choiceTypes,optionText,validOptionKey,figureAssetPath,validFigureRef,localStudySource,localStudyQuestion,localStudySolution} from './question-bank.mjs';",'')
    page.add_script_tag(type='module',content=code+'''
const s=(id,kind)=>({id,kind,title:id,institution:'fixture',year:2026,term:'fixture',reviewStatus:'verified',publicationStatus:'approved',rightsEvidence:'fixture',url:'https://example.invalid/'+id});
const course={manifest:{schemaVersion:1,sourceRegistry:'sources/registry.json',languages:['fa','en'],syllabus:[],id:'fixture',title:{fa:'fixture',en:'fixture'},status:'draft',lessons:[{id:'lesson',title:{fa:'lesson',en:'lesson'},sourceIds:['slide']}],assessments:[{id:'exam-1',kind:'exam',sourceId:'exam',questionIds:['q1','q2','q3','q4']},{id:'empty',kind:'exercise',sourceId:'exercise',questionIds:[]}]},sources:[s('exam','exam'),{...s('exercise','exercise'),publicationStatus:'pending'},s('answer','solution'),s('slide','slide')]};
const q={id:'q1',type:'mcq',lessonIds:['lesson'],lessonEvidence:[{lessonId:'lesson',sourceId:'slide',locator:{page:1}}],sourceId:'exam',publicationStatus:'approved',locator:{page:1,question:2},points:3,original:{language:'en',text:'<img src=x> fixture',options:['A','B'],figures:[]},translation:{language:'fa',text:'fixture-fa',options:['الف','ب'],reviewStatus:'verified'},officialSolution:{status:'verified',sourceId:'answer',locator:{page:2},text:'English answer',translation:'Persian answer',optionIndices:{en:[1],fa:[0]}},educationalExplanation:{text:'explanation',origin:'fixture',reviewStatus:'verified'}};
const hidden={...q,id:'q2',locator:{page:1,question:3},lessonIds:[],lessonEvidence:[],publicationStatus:'pending',original:{...q.original,text:'hidden fixture'}};
const multi={...q,id:'q3',type:'multi',locator:{page:1,question:4},lessonIds:[],lessonEvidence:[],original:{...q.original,options:['A','B','C']},officialSolution:{...q.officialSolution,text:null,translation:null,optionIndices:{en:[0,2]}}};
const descriptive={...q,id:'q4',type:'descriptive',locator:{page:1,question:5},lessonIds:[],lessonEvidence:[],original:{...q.original,options:[]},translation:{...q.translation,options:[]},officialSolution:{status:'not_found',sourceId:null,locator:null}};
const bank=createQuestionBank(course,[q,hidden,multi,descriptive]);
window.revoked=[];const env={URL:{createObjectURL:b=>URL.createObjectURL(b),revokeObjectURL:u=>{revoked.push(u);URL.revokeObjectURL(u)}},fetch:async()=>{throw Error('unexpected network')}};
let panel;mountShell(document.querySelector('#app'),course,window,(root,view)=>{panel?.dispose();panel=renderAssessment(root,view,course,bank,'https://uni.test/courses/fixture/',env);});
''')
    page.locator('nav a').filter(has_text='exam').click()
    panel=page.locator('[data-assessment-panel]');expect(panel.locator('[data-question-count]')).to_contain_text('4');expect(panel.locator('[data-question]')).to_have_count(3)
    expect(panel.locator('[data-mode=original]')).to_be_enabled();expect(panel.locator('[data-mode=solution]')).to_be_enabled();expect(panel.locator('[data-mode=bilingual]')).to_have_attribute('aria-pressed','true')
    card=panel.locator('[data-question=q1]');fa=card.locator('.assessment-language.fa');en=card.locator('.assessment-language.en');assert fa.bounding_box()['x']>en.bounding_box()['x'];assert fa.evaluate('e=>getComputedStyle(e).textAlign')=='right';assert en.evaluate('e=>getComputedStyle(e).textAlign')=='left'
    expect(en).to_contain_text('<img src=x> fixture');assert panel.locator('img').count()==0;assert 'hidden fixture' not in panel.inner_text()
    fa.locator('.assessment-option').nth(0).click();en.locator('.assessment-option').nth(0).click();en.locator('.assessment-option').nth(1).click()
    expect(en.locator('.assessment-option').nth(0)).to_have_attribute('aria-pressed','false');expect(fa.locator('.assessment-option').nth(0)).to_have_attribute('aria-pressed','true')
    assert panel.locator('.assessment-option.correct').count()==0
    fa.get_by_role('button',name='جواب').click();expect(fa.locator('.assessment-answer')).to_be_visible();expect(en.locator('.assessment-answer')).not_to_be_visible()
    en.get_by_role('button',name='Solution').click();fa.get_by_role('button',name='جواب').click();expect(en.locator('.assessment-answer')).to_be_visible();expect(fa.locator('.assessment-answer')).not_to_be_visible()
    expect(en.locator('[data-grade]')).to_have_text('Correct');expect(fa.locator('.assessment-option.correct')).to_have_count(0)
    en.locator('.assessment-option').nth(0).click();expect(en.locator('[data-grade]')).to_have_text('Incorrect');expect(en.locator('.assessment-option.wrong')).to_have_count(1)
    multi=panel.locator('[data-question=q3]');men=multi.locator('.assessment-language.en');mfa=multi.locator('.assessment-language.fa')
    expect(mfa.get_by_role('button',name='جواب')).to_be_disabled();mfa.locator('.assessment-option').nth(0).click();expect(mfa.locator('.assessment-option').nth(0)).to_have_attribute('aria-pressed','true')
    men.locator('.assessment-option').nth(0).click();men.get_by_role('button',name='Solution').click();expect(men.locator('[data-grade]')).to_have_text('Incorrect');men.locator('.assessment-option').nth(2).click();expect(men.locator('[data-grade]')).to_have_text('Correct');men.locator('.assessment-option').nth(1).click();expect(men.locator('[data-grade]')).to_have_text('Incorrect')
    desc=panel.locator('[data-question=q4]');desc.get_by_label('Your answer').fill('fixture');expect(desc.get_by_label('پاسخ شخصی')).to_have_value('');expect(desc.get_by_role('button',name='Solution')).to_be_disabled()
    desc.get_by_label('Self-assessment').select_option('partial');expect(desc.get_by_label('خودارزیابی پاسخ')).to_have_value('')
    panel.get_by_role('button',name='گزارش پاسخ‌ها و نمره').click();expect(panel.locator('[data-score-lang=en]')).to_contain_text('Self-reviewed: 1')
    expect(card.locator('details summary')).to_have_text('توضیح آموزشی (غیررسمی)');assert panel.locator('iframe').count()==0
    panel.locator('[data-mode=original]').click();expect(panel.get_by_role('link',name='باز کردن منبع اصلی')).to_have_attribute('href','https://example.invalid/exam');panel.locator('[data-mode=bilingual]').click()
    original=panel.get_by_label('معرفی PDF صورت سؤال');solution=panel.get_by_label('معرفی PDF پاسخ‌نامه');original.set_input_files(dict(name='fake.pdf',mimeType='application/pdf',buffer=b'bad'));expect(panel.get_by_text('فایل PDF معتبر نیست.')).to_be_visible();expect(panel.locator('[data-mode=original]')).to_be_enabled()
    original.set_input_files(dict(name='fixture.pdf',mimeType='application/pdf',buffer=buf.getvalue()));expect(panel.locator('iframe')).to_have_count(1);expect(panel.locator('[data-mode=original]')).to_have_attribute('aria-pressed','true');url=panel.locator('iframe').get_attribute('src')
    solution.set_input_files(dict(name='solution.pdf',mimeType='application/pdf',buffer=buf.getvalue()));expect(panel.locator('[data-mode=solution]')).to_have_attribute('aria-pressed','true');expect(panel.locator('iframe')).to_have_count(1);assert url in page.evaluate('revoked')
    page.locator('nav a').filter(has_text='lesson').click();expect(panel.locator('[data-question]')).to_have_count(1);expect(panel.locator('[data-mode]')).to_have_count(0);assert panel.locator('iframe').count()==0
    page.locator('nav a').filter(has_text='exercise').click();expect(panel.locator('[data-mode=bilingual]')).to_be_disabled();expect(panel.locator('[data-mode=original]')).to_be_disabled();expect(panel.locator('[data-mode=solution]')).to_be_disabled();expect(panel.locator('[data-question]')).to_have_count(0)
    page.locator('nav a').filter(has_text='آزمون جامع تمرینی').click();expect(panel.get_by_role('button',name='شروع آزمون تمرینی')).to_be_visible()
    panel.get_by_label('پنهان‌بودن پاسخ تا گزارش نمره').check();panel.get_by_label('نوع سؤال آزمون').select_option('mcq')
    panel.get_by_role('button',name='شروع آزمون تمرینی').click();expect(panel.locator('[data-question]')).to_have_count(1)
    en=panel.locator('.assessment-language.en');expect(en.get_by_role('button',name='Solution')).to_be_disabled();panel.get_by_role('button',name='گزارش پاسخ‌ها و نمره').click();expect(en.get_by_role('button',name='Solution')).to_be_enabled();en.locator('.assessment-option').nth(1).click();page.once('dialog',lambda dialog:dialog.accept());en.get_by_role('button',name='Clear this response').click();expect(en.locator('.assessment-option').nth(1)).to_have_attribute('aria-pressed','false')
    panel.get_by_label('نوع سؤال آزمون').select_option('descriptive');panel.get_by_role('button',name='شروع آزمون تمرینی').click();expect(panel.locator('[data-question]')).to_have_count(0)
    panel.get_by_label('نوع سؤال آزمون').select_option('all');panel.locator('fieldset input[type=checkbox][value=lesson]').uncheck();panel.get_by_role('button',name='شروع آزمون تمرینی').click();expect(panel.locator('[data-question]')).to_have_count(0)
    assert not errors,errors
    browser.close()
print('A02 Chromium: three modes, local PDF validation/cleanup, two languages/independent answers, safe text, private filtering, shared lesson cards, empty exercise passed.')
