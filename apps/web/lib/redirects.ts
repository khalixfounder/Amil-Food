const cat = '/katalog', p = (s: string) => `/mahsulot/${s}`;
export const OLD: [string, string][] = [
  ['/contacts', '/aloqa'], ['/about', '/kompaniya'], ['/produkty', cat], ['/informaciya', '/yordamchi'], ['/search', cat], ['/map', cat],
  ['/krahmaly-nativnye', `${cat}?category=native`], ['/krahmaly-modificirovannye', `${cat}?category=modified`], ['/krahmaly-kms-daniya', `${cat}?category=modified`],
  ['/kartofelnye-modificirovannye-krahmaly', `${cat}?category=modified`], ['/modificirovannye-kukuruznye-krahmaly', `${cat}?category=modified`], ['/modificirovannye-tapiokovye-krahmaly', `${cat}?category=modified`],
  ['/kartofelnyj-krahmal', p('kartoshka-kraxmali')], ['/kukuruznyj-krahmal', p('makkajoxori-kraxmali')], ['/pshenichnyj-krahmal', p('bugdoy-kraxmali')], ['/tapiokovyj-krahmal', p('tapioka-kraxmali')], ['/gorohovyj-krahmal', p('noxat-kraxmali')], ['/risovyj-krahmal', p('guruch-kraxmali')],
  ['/glicerin', p('glitserin-e422')], ['/maltodekstrin', p('maltodekstrin-de-18-20')], ['/funkcionalnye-smesi', `${cat}?category=blends`], ['/product/:rest*', cat], ['/produkty/:rest*', cat],
];
