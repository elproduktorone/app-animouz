'use strict';
const sh = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
function L(id, name, e, ask, text) {
  const rows = text.trim().split('\n').map((l) => l.split('|').map((x) => x.trim())), goods = rows.map((r) => r[1]);
  return { id, name, e, qs: rows.map((r) => { let w = r.slice(2); if (w.length < 2) w = w.concat(sh(goods.filter((g) => g !== r[1] && !w.includes(g))).slice(0, 2 - w.length)); return { q: r[0], ask, ch: [r[1]].concat(w.slice(0, 3)) }; }) };
}
module.exports = [
  L('en_num', 'Les nombres', '\u{1F522}', 'Comment dit-on en anglais ?', `
1|One
2|Two
3|Three
4|Four
5|Five
6|Six
7|Seven
8|Eight
9|Nine
10|Ten`),
  L('en_ani', 'Les animaux', '\u{1F436}', 'Comment dit-on en anglais ?', `
\u{1F436}|Dog
\u{1F431}|Cat
\u{1F434}|Horse
\u{1F42E}|Cow
\u{1F41F}|Fish
\u{1F426}|Bird
\u{1F430}|Rabbit
\u{1F437}|Pig`),
  L('en_fam', 'La famille', '\u{1F46A}', 'Comment dit-on en anglais ?', `
Maman|Mother
Papa|Father
Fr\u00e8re|Brother
S\u0153ur|Sister
Grand-m\u00e8re|Grandmother
Grand-p\u00e8re|Grandfather
B\u00e9b\u00e9|Baby`),
  L('en_fruit', 'Fruits et repas', '\u{1F34E}', 'Comment dit-on en anglais ?', `
\u{1F34E}|Apple
\u{1F34C}|Banana
\u{1F353}|Strawberry
\u{1F35E}|Bread
\u{1F95B}|Milk
\u{1F4A7}|Water
\u{1F9C0}|Cheese
\u{1F36B}|Chocolate`),
  L('en_house', 'La maison', '\u{1F3E0}', 'Comment dit-on en anglais ?', `
La maison|House
La porte|Door
La fen\u00eatre|Window
Le lit|Bed
La table|Table
La chaise|Chair
La cuisine|Kitchen`),
  L('en_body', 'Le corps', '\u{1F590}', 'Comment dit-on en anglais ?', `
La main|Hand
Le pied|Foot
La t\u00eate|Head
Le nez|Nose
La bouche|Mouth
Les yeux|Eyes
Les oreilles|Ears`),
  L('en_days', 'Les jours', '\u{1F4C5}', 'Comment dit-on en anglais ?', `
Lundi|Monday
Mardi|Tuesday
Mercredi|Wednesday
Jeudi|Thursday
Vendredi|Friday
Samedi|Saturday
Dimanche|Sunday`),
  L('en_verbs', 'Les verbes', '\u{1F3C3}', 'Comment dit-on en anglais ?', `
Manger|Eat
Boire|Drink
Dormir|Sleep
Courir|Run
Jouer|Play
Chanter|Sing
Aimer|Love
Parler|Speak`),
  L('en_phr', 'Phrases utiles', '\u{1F4AC}', 'Comment dit-on en anglais ?', `
Comment tu t'appelles ?|What is your name?|How are you?|Where are you?
Je m'appelle Vivi|My name is Vivi|I am hungry|I am happy
Comment vas-tu ?|How are you?|What is your name?|Good night
J'ai faim|I am hungry|I am happy|I am tired
Bonne nuit|Good night|Good morning|Goodbye
Bonjour (le matin)|Good morning|Good night|Thank you
Je t'aime|I love you|I see you|I hear you`)
];
