# استاندارد ورود درس جدید

1. مالک/مسئول درس syllabus و اسلاید اصلی استاد، فهرست منابع واقعی و مجوزها را ارائه دهد؛ نبود داده BLOCKED است.
2. پوشه courses/<course-id>/ با manifest مطابق templates/course.json و schema نسخه‌دار؛ شناسهٔ ثابت و عنوان فارسی/انگلیسی؛ درس‌ها با ترتیب و پیوند منابع.
3. ثبت منابع مطابق [source-policy](source-policy.md) و templates/source.example.json؛ نوع، عنوان، دانشگاه، سال/ترم، URL/locator، reviewStatus و publicationStatus؛ منابع خصوصی فقط محلی.
4. اسلاید و جزوه در مسیرهای مربوط، پادکست با فایل مجاز یا محلی و timeline مستند (صفحه و زمان)، بدون تولید شاهد ساختگی.
5. سؤال‌ها با templates/question.example.json، شناسهٔ یکتا، متن اصلی و ترجمه وفادار، گزینه، نمره، شکل و locator؛ پاسخ رسمی جدا از توضیح آموزشی. انتساب درس فقط با شاهد اسلاید.
6. آزمون manifest، refs، حقوق، نمایش دوزبانه، آفلاین و عدم تداخل state. درس draft می‌ماند تا بازبینی علمی و مجوزهای لازم ثبت شوند؛ افزودن درس نباید تغییر در engine نیاز داشته باشد.
7. گزارش import شامل شمار فایل/درس/سؤال، خطا، موارد ناقص، commit و نتیجه آزمون؛ انتشار فقط پس از پذیرش.

## اجرای ابزار ورود (I01)
در شاخهٔ develop/course-import، از ریشهٔ مخزن:
```sh
node scripts/import-course.mjs /path/to/course-directory
node scripts/import-course.mjs /path/to/course-directory --stage
python3 scripts/serve-uni.py <course-id> --staged
```
پوشهٔ ورودی باید course.json، رجیستری زیر sources/ و questions/registry.json داشته باشد. دستور اول فقط گزارش ساختاری می‌دهد؛ دستور دوم draft را در local/course-imports/courses/<course-id>/ خارج Git و بدون بازنویسی کپی می‌کند. رسانهٔ ثبت‌شده با حق انتشار مستند و مسیر امن زیر public-assets کپی می‌شود؛ بقیه فایل‌ها در محل اولیه می‌مانند. گزارش draft ناقص به معنی آماده بودن درس نیست. اجرای محلی با موتور مشترک انجام می‌شود؛ هیچ مجوز انتشار خودکار صادر نمی‌شود. شرح قرارداد و آزمون در engine/import/README.md شاخهٔ توسعه.

## ورود خصوصی از رابط (نسخه آزمایشی)
از worktree توسعه با Node/npm و Python3: ابتدا `npm install --ignore-scripts --omit=optional --no-audit --no-fund --package-lock=false` (نصب یک‌باره PDF.js محلی)، سپس `python3 scripts/serve-uni.py --intake --port 8766`. دستور یکپارچه با SHA ثابت در HANDOFF. فایل‌ها با نام اصلی در IndexedDB همان پروفایل/origin ذخیره می‌شوند، نه در Git، سرور یا backup JSON. نقش پیشنهادی را بررسی کنید؛ اگر مبهم است انتخاب کنید. صفحه و بازه زمان فقط با نگاشت معلوم وارد شود؛ بدون آن صوت مستقل پخش می‌شود. هیچ داده آموزشی یا مجوز انتشار تولید نمی‌شود؛ دوره خصوصی با draft عمومی و منابع تأییدشده فرق دارد. برای بازیابی همان پورت/پروفایل و فایل اصلی را نگه دارید.
