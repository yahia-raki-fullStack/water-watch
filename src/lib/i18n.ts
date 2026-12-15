export const LANGS = ['ar', 'fr', 'en'] as const
export type Lang = (typeof LANGS)[number]

export const isLang = (v: string | undefined): v is Lang => LANGS.includes(v as Lang)

const LOCALE: Record<Lang, string> = { ar: 'ar-MA', fr: 'fr-MA', en: 'en-GB' }
export const dir = (lang: Lang) => (lang === 'ar' ? 'rtl' : 'ltr')

export const fmt = (lang: Lang) => {
  const locale = LOCALE[lang]
  const pct = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 2 })
  const one = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const two = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const signed = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return {
    pct: (v: number) => pct.format(v / 100),
    num: (v: number) => one.format(v),
    exact: (v: number) => two.format(v),
    points: (v: number) => signed.format(v),
    date: (iso: string) => date.format(new Date(iso)),
    shortDate: (iso: string) => short.format(new Date(iso)),
  }
}

type Dict = {
  site: string
  tagline: string
  nav: { home: string; dams: string; data: string; about: string }
  langName: string
  skip: string
  hero: { title: (pct: string) => string; lastYear: (pct: string) => string; stock: (stock: string, cap: string) => string; asOf: (date: string) => string }
  unit: string
  mapTitle: string
  dam3d: (pct: string) => string
  mapNote: (shown: number, total: number) => string
  mapHow: string
  zoom: { in: string; out: string; reset: string; how: string }
  basinsTitle: string
  basinsIntro: string
  basin: string
  dam: string
  dams: string
  rate: string
  stock: string
  capacity: string
  capacityNote: string
  lastYear: string
  change: string
  changeVsLastYear: string
  noLastYear: string
  pointsUnit: string
  damCount: (n: number) => string
  higher: string
  lower: string
  allDams: string
  damsIntro: string
  search: string
  allBasins: string
  noMatch: string
  shownOf: (shown: string, total: string) => string
  history: string
  historyOne: (date: string) => string
  historyRange: (from: string, to: string, n: number) => string
  location: string
  locationFrom: (source: string) => string
  noLocation: string
  dam3dSite: (pct: string, bedDrawn: boolean) => string
  design: string
  kind: string
  kindName: { embankment: string; gravity: string; arch: string; concrete: string }
  kindFrom: { wikidata: string; osm: string; photo: string; footprint: (width: string) => string }
  footprintWidth: string
  heightLabel: string
  outlineFrom: string
  metres: string
  photoBy: (author: string) => string
  photoUnknown: string
  photoVia: string
  /** Shown where no freely licensed photo exists: why there is none, and where to look instead. */
  noPhoto: string
  searchPhotos: string
  searchQuery: (latin: string, arabic: string) => string
  addPhoto: string
  inBasin: (basin: string) => string
  damsInBasin: string
  sourceLine: string
  source: string
  notOfficial: string
  openData: string
  repo: string
  dataPage: { title: string; intro: string; files: string; columns: string; licence: string; licenceText: string; placesText: string; daily: string; download: string }
  about: { title: string; body: string[]; checksTitle: string; checks: string[]; limitsTitle: string; limits: string[] }
  descriptions: { home: string; dams: string; data: string; about: string }
}

const ar: Dict = {
  site: 'مرصد الماء',
  tagline: 'نسبة ملء سدود المغرب، تُحدَّث كل يوم',
  nav: { home: 'الخريطة', dams: 'كل السدود', data: 'البيانات المفتوحة', about: 'عن المشروع' },
  langName: 'العربية',
  skip: 'انتقل إلى المحتوى',
  hero: {
    title: (p) => `سدود المغرب ممتلئة بنسبة ${p}`,
    lastYear: (p) => `في نفس اليوم من السنة الماضية كانت النسبة ${p}.`,
    stock: (s, c) => `المخزون ${s} مليون م³ من سعة ${c} مليون م³.`,
    asOf: (d) => `أرقام وزارة التجهيز والماء ليوم ${d}`,
  },
  unit: 'مليون م³',
  mapTitle: 'كل سد على الخريطة',
  dam3d: (p) => `رسم توضيحي: مستوى الماء يمثل نسبة الملء، ${p}. الوادي مرسوم للتوضيح وليس الموقع الحقيقي. اسحب لتدوير المشهد.`,
  mapNote: (s, t) => `يظهر ${s} سدا من أصل ${t}. باقي السدود لم نجد لها بعد موقعا موثقا، وهي موجودة في الجدول.`,
  mapHow: 'طول الأنبوب يمثل سعة السد، والماء بداخله نسبة الملء.',
  zoom: { in: 'تكبير', out: 'تصغير', reset: 'إظهار الخريطة كاملة', how: 'للتكبير: عجلة الفأرة فوق الخريطة، أو الأزرار، أو نقرة مزدوجة، أو إصبعان على الهاتف. اسحب لتحريك الخريطة.' },
  basinsTitle: 'الأحواض المائية التسعة',
  basinsIntro: 'الخط الرفيع يحدد النسبة في نفس اليوم من السنة الماضية.',
  basin: 'الحوض',
  dam: 'السد',
  dams: 'السدود',
  rate: 'نسبة الملء',
  stock: 'المخزون',
  capacity: 'السعة',
  capacityNote: 'السعة محسوبة من المخزون ونسبة الملء.',
  lastYear: 'السنة الماضية',
  change: 'الفرق',
  changeVsLastYear: 'الفرق مع السنة الماضية',
  noLastYear: 'لا رقم للسنة الماضية',
  pointsUnit: 'نقطة',
  damCount: (n) => (n === 1 ? 'سد واحد' : n === 2 ? 'سدان' : n <= 10 ? `${n} سدود` : `${n} سدا`),
  higher: 'أعلى من السنة الماضية',
  lower: 'أقل من السنة الماضية',
  allDams: 'كل السدود',
  damsIntro: 'ابحث عن سد، أو اختر حوضا، أو رتّب حسب أي عمود.',
  search: 'ابحث باسم السد',
  allBasins: 'كل الأحواض',
  noMatch: 'لا يوجد سد بهذا الاسم. جرّب جزءا من الاسم أو اختر كل الأحواض.',
  shownOf: (s, t) => `${s} من ${t}`,
  history: 'التطور اليومي',
  historyOne: (d) => `بدأ التسجيل يوم ${d}. سيظهر المنحنى ابتداء من اليوم الثاني.`,
  historyRange: (f, t, n) => `من ${f} إلى ${t}، ${n} يوم مسجل`,
  location: 'الموقع',
  locationFrom: (s) => `الموقع مأخوذ من ${s}`,
  noLocation: 'لم نجد بعد موقعا موثقا لهذا السد، لذلك لا يظهر على الخريطة.',
  dam3dSite: (p, bed) => `الموقع الحقيقي: التضاريس من بيانات ارتفاع مفتوحة، وشكل السد من OpenStreetMap. الماء معبأ حسب الحجم إلى ${p}. الارتفاعات مضخمة بمرة ونصف${bed ? '، وقاع البحيرة الذي كان تحت الماء وقت المسح مرسوم وليس مقاسا' : ''}. اسحب لتدوير المشهد.`,
  design: 'السد',
  kind: 'النوع',
  kindName: { embankment: 'سد ركامي (ردم من التراب والصخر)', gravity: 'سد ثقلي من الخرسانة', arch: 'سد قوسي من الخرسانة', concrete: 'سد من الخرسانة' },
  kindFrom: { wikidata: 'حسب Wikidata', osm: 'حسب OpenStreetMap', photo: 'كما تظهر صورته؛ نوعه بالتحديد غير مسجل', footprint: (w) => `تقدير من عرض قاعدته على الخريطة (${w} م)، لأن نوعه غير مسجل` },
  footprintWidth: 'عرض القاعدة على الخريطة',
  heightLabel: 'الارتفاع',
  outlineFrom: 'شكل السد على OpenStreetMap',
  metres: 'م',
  photoBy: (a) => `صورة: ${a}`,
  photoUnknown: 'صورة: مؤلف غير معروف',
  photoVia: 'عبر ويكيميديا كومنز',
  noPhoto: 'لا توجد بعد صورة لهذا السد برخصة حرة تسمح لنا بنشرها هنا.',
  searchPhotos: 'شاهد صور هذا السد على صور Google',
  searchQuery: (_latin, arabic) => `سد ${arabic}`,
  addPhoto: 'التقطت صورة له؟ ارفعها إلى ويكيميديا كومنز برخصة حرة لتظهر هنا.',
  inBasin: (b) => `حوض ${b}`,
  damsInBasin: 'سدود هذا الحوض',
  sourceLine: 'المصدر: وزارة التجهيز والماء، منصة "ماء ديالنا".',
  source: 'المصدر',
  notOfficial: 'هذا الموقع ليس مصدرا رسميا. الأرقام تُنقل كما تنشرها الوزارة.',
  openData: 'البيانات المفتوحة',
  repo: 'الكود والبيانات على GitHub',
  dataPage: {
    title: 'البيانات المفتوحة',
    intro: 'كل الأرقام المعروضة هنا متاحة للتحميل، يوما بيوم، في ملفات CSV وJSON.',
    files: 'الملفات',
    columns: 'الأعمدة',
    licence: 'شروط الاستعمال',
    licenceText: 'الأرقام من نشر وزارة التجهيز والماء. يمكنك استعمال هذه الملفات بحرية مع ذكر الوزارة كمصدر.',
    placesText: 'مواقع السدود مأخوذة من Wikidata (CC0) ومن OpenStreetMap (رخصة ODbL، مع ذكر المساهمين). كل موقع مرفوق برابط مصدره. حين يكون شكل السد مرسوما على OpenStreetMap، يعتمد المشهد ثلاثي الأبعاد على هذا الشكل، وعلى نوع السد وارتفاعه من Wikidata إن وُجدا، وعلى التضاريس من Terrain Tiles على AWS Open Data (أغلبها من SRTM التابع لناسا، ملك عام)، وعلى ألوان صور القمر الصناعي Sentinel-2 cloudless 2016 من EOX (رخصة CC BY 4.0). الصور من ويكيميديا كومنز، ولكل صورة اسم صاحبها ورخصتها.',
    daily: 'نسخة كاملة لكل يوم بصيغة JSON',
    download: 'تحميل',
  },
  about: {
    title: 'عن المشروع',
    body: [
      'تنشر وزارة التجهيز والماء كل يوم نسبة ملء السدود على منصة "ماء ديالنا"، لكنها لا تحتفظ بالأرقام السابقة في مكان يسهل الرجوع إليه.',
      'هذا المشروع يقرأ تلك الأرقام مرتين في اليوم، ويحفظ كل يوم في ملفات مفتوحة، ويعرضها على هذه الصفحات. مع مرور الأيام يتكون سجل يمكن لأي أحد استعماله.',
    ],
    checksTitle: 'التحقق قبل الحفظ',
    checks: [
      'مجموع مخزون السدود يساوي مخزون الحوض، ومجموع الأحواض يساوي المخزون الوطني.',
      'النسبة الوطنية تساوي المخزون مقسوما على السعة.',
      'عدد السدود في كل حوض يطابق العدد الذي تعلنه الوزارة.',
      'إذا فشل أي تحقق، لا يُحفظ شيء ويُترك اليوم فارغا.',
    ],
    limitsTitle: 'حدود البيانات',
    limits: [
      'رقم "السنة الماضية" هو رقم الوزارة نفسها لنفس اليوم، وليس قراءة قمنا بها.',
      'السجل يبدأ يوم 14 دجنبر 2026، ولا توجد أيام قبله.',
      'قد تصحح الوزارة رقما بعد نشره. عندها نحفظ الرقم المصحح لنفس اليوم.',
    ],
  },
  descriptions: {
    home: 'نسبة ملء سدود المغرب اليوم، حسب الحوض وحسب السد، من أرقام وزارة التجهيز والماء.',
    dams: 'جدول كل سدود المغرب مع نسبة الملء والمخزون والسعة.',
    data: 'تحميل أرقام سدود المغرب اليومية بصيغة CSV وJSON.',
    about: 'كيف يجمع مرصد الماء أرقام السدود ويتحقق منها.',
  },
}

const fr: Dict = {
  site: 'Water Watch',
  tagline: 'Le remplissage des barrages du Maroc, mis à jour chaque jour',
  nav: { home: 'Carte', dams: 'Tous les barrages', data: 'Données ouvertes', about: 'À propos' },
  langName: 'Français',
  skip: 'Aller au contenu',
  hero: {
    title: (p) => `Les barrages du Maroc sont remplis à ${p}`,
    lastYear: (p) => `Le même jour l’an dernier, ils l’étaient à ${p}.`,
    stock: (s, c) => `${s} millions de m³ stockés, pour une capacité de ${c} millions de m³.`,
    asOf: (d) => `Chiffres du ministère de l’Équipement et de l’Eau pour le ${d}`,
  },
  unit: 'millions de m³',
  mapTitle: 'Chaque barrage sur la carte',
  dam3d: (p) => `Illustration : le niveau de l’eau suit le taux de remplissage, ${p}. La vallée est imaginée, ce n’est pas le site réel. Faites glisser pour tourner la vue.`,
  mapNote: (s, t) => `${s} barrages sur ${t} sont placés. Les autres n’ont pas encore de position sourcée ; ils figurent dans le tableau.`,
  mapHow: 'La hauteur du tube suit la capacité du barrage, l’eau à l’intérieur son taux de remplissage.',
  zoom: { in: 'Zoomer', out: 'Dézoomer', reset: 'Voir toute la carte', how: 'Pour zoomer : la molette sur la carte, les boutons, un double clic ou deux doigts sur téléphone. Faites glisser pour déplacer la carte.' },
  basinsTitle: 'Les neuf bassins hydrauliques',
  basinsIntro: 'Le trait fin marque le taux du même jour l’an dernier.',
  basin: 'Bassin',
  dam: 'Barrage',
  dams: 'Barrages',
  rate: 'Remplissage',
  stock: 'Réserve',
  capacity: 'Capacité',
  capacityNote: 'Capacité calculée à partir de la réserve et du taux.',
  lastYear: 'L’an dernier',
  change: 'Écart',
  changeVsLastYear: 'Écart avec l’an dernier',
  noLastYear: 'Pas de chiffre pour l’an dernier',
  pointsUnit: 'points',
  damCount: (n) => (n === 1 ? '1 barrage' : `${n} barrages`),
  higher: 'Plus haut que l’an dernier',
  lower: 'Plus bas que l’an dernier',
  allDams: 'Tous les barrages',
  damsIntro: 'Cherchez un barrage, choisissez un bassin ou triez par colonne.',
  search: 'Chercher un barrage',
  allBasins: 'Tous les bassins',
  noMatch: 'Aucun barrage de ce nom. Essayez une partie du nom ou tous les bassins.',
  shownOf: (s, t) => `${s} sur ${t}`,
  history: 'Évolution jour par jour',
  historyOne: (d) => `Le relevé a commencé le ${d}. La courbe apparaîtra dès le deuxième jour.`,
  historyRange: (f, t, n) => `Du ${f} au ${t}, ${n} jours relevés`,
  location: 'Position',
  locationFrom: (s) => `Position issue de ${s}`,
  noLocation: 'Ce barrage n’a pas encore de position sourcée, il n’apparaît donc pas sur la carte.',
  dam3dSite: (p, bed) => `Le site réel : le relief vient de données d’altitude ouvertes, la forme du barrage d’OpenStreetMap. L’eau remplit le volume à ${p}. Les hauteurs sont exagérées de moitié${bed ? ', et le fond du lac, sous l’eau lors du relevé, est dessiné, pas mesuré' : ''}. Faites glisser pour tourner la vue.`,
  design: 'Le barrage',
  kind: 'Type',
  kindName: { embankment: 'barrage en remblai (terre et enrochement)', gravity: 'barrage-poids en béton', arch: 'barrage-voûte en béton', concrete: 'barrage en béton' },
  kindFrom: { wikidata: 'selon Wikidata', osm: 'selon OpenStreetMap', photo: 'comme le montre sa photo ; son type exact n’est pas renseigné', footprint: (w) => `estimé d’après la largeur de son emprise sur la carte (${w} m), car le type n’est pas renseigné` },
  footprintWidth: 'Largeur de l’emprise',
  heightLabel: 'Hauteur',
  outlineFrom: 'Forme du barrage sur OpenStreetMap',
  metres: 'm',
  photoBy: (a) => `Photo : ${a}`,
  photoUnknown: 'Photo : auteur inconnu',
  photoVia: 'via Wikimedia Commons',
  noPhoto: 'Il n’existe pas encore de photo de ce barrage sous licence libre que nous puissions publier ici.',
  searchPhotos: 'Voir des photos de ce barrage sur Google Images',
  searchQuery: (latin) => `barrage ${latin}`,
  addPhoto: 'Vous en avez pris une ? Déposez-la sur Wikimedia Commons sous licence libre pour qu’elle apparaisse ici.',
  inBasin: (b) => `Bassin ${b}`,
  damsInBasin: 'Les barrages du bassin',
  sourceLine: 'Source : ministère de l’Équipement et de l’Eau, plateforme Maa Dialna.',
  source: 'Source',
  notOfficial: 'Ce site n’est pas une source officielle. Les chiffres sont repris tels que le ministère les publie.',
  openData: 'Données ouvertes',
  repo: 'Code et données sur GitHub',
  dataPage: {
    title: 'Données ouvertes',
    intro: 'Tous les chiffres affichés ici se téléchargent, jour par jour, en CSV et en JSON.',
    files: 'Fichiers',
    columns: 'Colonnes',
    licence: 'Conditions de réutilisation',
    licenceText: 'Les chiffres sont publiés par le ministère de l’Équipement et de l’Eau. Vous pouvez réutiliser ces fichiers librement en citant le ministère.',
    placesText: 'Les positions des barrages viennent de Wikidata (CC0) et d’OpenStreetMap (licence ODbL, © contributeurs OpenStreetMap). Chaque position garde le lien vers sa source. Quand la forme du barrage est cartographiée sur OpenStreetMap, la vue 3D s’appuie sur cette forme, sur le type et la hauteur du barrage selon Wikidata quand ils y figurent, et sur le relief des Terrain Tiles d’AWS Open Data (surtout SRTM de la NASA, domaine public), coloré par l’imagerie satellite Sentinel-2 cloudless 2016 d’EOX (CC BY 4.0). Les photos viennent de Wikimedia Commons, chacune avec son auteur et sa licence.',
    daily: 'Un relevé complet par jour, en JSON',
    download: 'Télécharger',
  },
  about: {
    title: 'À propos',
    body: [
      'Le ministère de l’Équipement et de l’Eau publie chaque jour le taux de remplissage des barrages sur la plateforme Maa Dialna, mais les chiffres des jours passés n’y restent pas consultables.',
      'Ce projet relève ces chiffres deux fois par jour, garde chaque journée dans des fichiers ouverts et les affiche sur ces pages. Jour après jour, un historique se constitue, libre pour tous.',
    ],
    checksTitle: 'Vérifications avant enregistrement',
    checks: [
      'La somme des barrages donne la réserve du bassin, et la somme des bassins la réserve nationale.',
      'Le taux national correspond à la réserve divisée par la capacité.',
      'Chaque bassin compte autant de barrages que le ministère l’annonce.',
      'Si une vérification échoue, rien n’est enregistré pour ce jour.',
    ],
    limitsTitle: 'Limites',
    limits: [
      'Le chiffre « l’an dernier » est celui du ministère pour le même jour, pas un relevé de ce projet.',
      'L’historique commence le 14 décembre 2026 ; rien n’existe avant.',
      'Le ministère peut corriger un chiffre après publication ; le chiffre corrigé remplace alors celui du jour.',
    ],
  },
  descriptions: {
    home: 'Le taux de remplissage des barrages du Maroc aujourd’hui, par bassin et par barrage, d’après le ministère de l’Équipement et de l’Eau.',
    dams: 'Tous les barrages du Maroc avec leur remplissage, leur réserve et leur capacité.',
    data: 'Télécharger les chiffres quotidiens des barrages du Maroc en CSV et JSON.',
    about: 'Comment Water Watch relève et vérifie les chiffres des barrages.',
  },
}

const en: Dict = {
  site: 'Water Watch',
  tagline: 'How full Morocco’s dams are, updated every day',
  nav: { home: 'Map', dams: 'All dams', data: 'Open data', about: 'About' },
  langName: 'English',
  skip: 'Skip to content',
  hero: {
    title: (p) => `Morocco’s dams are ${p} full`,
    lastYear: (p) => `On the same day last year they were ${p} full.`,
    stock: (s, c) => `${s} million m³ stored, out of ${c} million m³ of capacity.`,
    asOf: (d) => `Figures from the Ministry of Equipment and Water for ${d}`,
  },
  unit: 'million m³',
  mapTitle: 'Every dam on the map',
  dam3d: (p) => `Illustration: the water level follows the fill rate, ${p}. The valley is imagined, not the real site. Drag to turn the view.`,
  mapNote: (s, t) => `${s} of ${t} dams are placed. The rest have no sourced location yet; they are in the table.`,
  mapHow: 'Each tube’s height follows the dam’s capacity; the water inside is how full it is.',
  zoom: { in: 'Zoom in', out: 'Zoom out', reset: 'Show the whole map', how: 'To zoom: the scroll wheel over the map, the buttons, a double click, or two fingers on a phone. Drag to move the map.' },
  basinsTitle: 'The nine river basins',
  basinsIntro: 'The thin line marks the level on the same day last year.',
  basin: 'Basin',
  dam: 'Dam',
  dams: 'Dams',
  rate: 'Full',
  stock: 'Stored',
  capacity: 'Capacity',
  capacityNote: 'Capacity is worked out from the stored volume and the fill rate.',
  lastYear: 'Last year',
  change: 'Change',
  changeVsLastYear: 'Change since last year',
  noLastYear: 'No figure for last year',
  pointsUnit: 'points',
  damCount: (n) => (n === 1 ? '1 dam' : `${n} dams`),
  higher: 'Higher than last year',
  lower: 'Lower than last year',
  allDams: 'All dams',
  damsIntro: 'Search for a dam, pick a basin, or sort by any column.',
  search: 'Search by dam name',
  allBasins: 'All basins',
  noMatch: 'No dam by that name. Try part of the name, or all basins.',
  shownOf: (s, t) => `${s} of ${t}`,
  history: 'Day by day',
  historyOne: (d) => `Recording started on ${d}. The line appears from the second day.`,
  historyRange: (f, t, n) => `${f} to ${t}, ${n} days recorded`,
  location: 'Location',
  locationFrom: (s) => `Location from ${s}`,
  noLocation: 'This dam has no sourced location yet, so it is not on the map.',
  dam3dSite: (p, bed) => `The real site: the ground comes from open elevation data, the wall’s shape from OpenStreetMap. Water fills the volume to ${p}. Heights are stretched by half${bed ? ', and the lake bed, under water when the ground was surveyed, is drawn, not measured' : ''}. Drag to turn the view.`,
  design: 'The dam',
  kind: 'Type',
  kindName: { embankment: 'embankment dam (earth and rock fill)', gravity: 'concrete gravity dam', arch: 'concrete arch dam', concrete: 'concrete dam' },
  kindFrom: { wikidata: 'from Wikidata', osm: 'from OpenStreetMap', photo: 'as its photo shows; its exact type is not recorded', footprint: (w) => `estimated from the width of its footprint on the map (${w} m), as its type is not recorded` },
  footprintWidth: 'Footprint width',
  heightLabel: 'Height',
  outlineFrom: 'The dam’s outline on OpenStreetMap',
  metres: 'm',
  photoBy: (a) => `Photo: ${a}`,
  photoUnknown: 'Photo: author unknown',
  photoVia: 'via Wikimedia Commons',
  noPhoto: 'There is no freely licensed photo of this dam yet that we can show here.',
  searchPhotos: 'See photos of this dam on Google Images',
  searchQuery: (latin) => `${latin} dam Morocco`,
  addPhoto: 'Taken one yourself? Upload it to Wikimedia Commons under a free licence and it will appear here.',
  inBasin: (b) => `${b} basin`,
  damsInBasin: 'Dams in this basin',
  sourceLine: 'Source: Ministry of Equipment and Water, Maa Dialna platform.',
  source: 'Source',
  notOfficial: 'This site is not an official source. Figures are shown as the ministry publishes them.',
  openData: 'Open data',
  repo: 'Code and data on GitHub',
  dataPage: {
    title: 'Open data',
    intro: 'Every figure on this site can be downloaded, day by day, as CSV and JSON.',
    files: 'Files',
    columns: 'Columns',
    licence: 'Reuse',
    licenceText: 'The figures are published by the Ministry of Equipment and Water. You are free to reuse these files; credit the ministry as the source.',
    placesText: 'Dam locations come from Wikidata (CC0) and OpenStreetMap (ODbL, © OpenStreetMap contributors). Every location keeps a link to its source. Where a dam’s outline is mapped in OpenStreetMap, its 3D view is built from that outline, from its type and height in Wikidata where recorded, and from the ground in the Terrain Tiles on AWS Open Data (mostly NASA’s SRTM, public domain), coloured from the Sentinel-2 cloudless 2016 satellite imagery by EOX (CC BY 4.0). Photos come from Wikimedia Commons, each with its author and licence.',
    daily: 'One complete reading per day, as JSON',
    download: 'Download',
  },
  about: {
    title: 'About',
    body: [
      'Every day the Ministry of Equipment and Water publishes how full each dam is on its Maa Dialna platform, but past days do not stay available there.',
      'This project reads those figures twice a day, keeps every day in open files, and shows them on these pages. Day by day it builds a record anyone can use.',
    ],
    checksTitle: 'Checks before saving',
    checks: [
      'The dams add up to their basin, and the basins add up to the national total.',
      'The national rate matches the stored volume divided by capacity.',
      'Each basin has as many dams as the ministry says it has.',
      'If any check fails, nothing is saved for that day.',
    ],
    limitsTitle: 'Limits',
    limits: [
      'The “last year” figure is the ministry’s own for the same day, not a reading this project took.',
      'The record starts on 14 December 2026; there is nothing earlier.',
      'The ministry may correct a figure after publishing it; the corrected figure then replaces that day’s.',
    ],
  },
  descriptions: {
    home: 'How full Morocco’s dams are today, by basin and by dam, from the Ministry of Equipment and Water.',
    dams: 'Every dam in Morocco with its fill rate, stored volume and capacity.',
    data: 'Download Morocco’s daily dam figures as CSV and JSON.',
    about: 'How Water Watch collects and checks the dam figures.',
  },
}

export const dict: Record<Lang, Dict> = { ar, fr, en }
