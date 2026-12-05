'use strict';
// Banque de questions du Quiz vérité : [question, bonne réponse, faux 1, faux 2, faux 3, fait appris]
const rnd = Math.random;
const pickN = (arr, n, not) => { const a = arr.filter((x) => x !== not); for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
const out = [];
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const de = (p) => (p.startsWith('le ') ? 'du ' + p.slice(3) : p.startsWith('les ') ? 'des ' + p.slice(4) : p.startsWith('la ') ? 'de la ' + p.slice(3) : p.startsWith('l’') ? 'de l’' + p.slice(2) : 'de ' + p);
// Les « faux » sont tirés au hasard à chaque partie : on construit des générateurs à la volée.
const gens = [];
const TIER = new Map(); // fait -> âge minimal (2 bébé, 3 enfant, 4 adolescent, 5 adulte)
const add = (q, good, pool, fact, t) => { TIER.set(fact, t || 4); gens.push(() => [q, good].concat(pickN(pool, 3, good)).concat([fact])); };

const CAP = [['la France', 'Paris'], ['l’Italie', 'Rome'], ['l’Espagne', 'Madrid'], ['l’Allemagne', 'Berlin'], ['le Portugal', 'Lisbonne'], ['la Belgique', 'Bruxelles'], ['la Suisse', 'Berne'], ['le Royaume-Uni', 'Londres'], ['l’Irlande', 'Dublin'], ['les Pays-Bas', 'Amsterdam'], ['la Grèce', 'Athènes'], ['l’Autriche', 'Vienne'], ['la Pologne', 'Varsovie'], ['la Suède', 'Stockholm'], ['la Norvège', 'Oslo'], ['le Danemark', 'Copenhague'], ['la Finlande', 'Helsinki'], ['la Russie', 'Moscou'], ['le Japon', 'Tokyo'], ['la Chine', 'Pékin'], ['l’Inde', 'New Delhi'], ['l’Égypte', 'Le Caire'], ['le Maroc', 'Rabat'], ['l’Algérie', 'Alger'], ['la Tunisie', 'Tunis'], ['le Canada', 'Ottawa'], ['les États-Unis', 'Washington'], ['le Mexique', 'Mexico'], ['le Brésil', 'Brasilia'], ['l’Argentine', 'Buenos Aires'], ['le Pérou', 'Lima'], ['l’Australie', 'Canberra'], ['la Turquie', 'Ankara'], ['la Corée du Sud', 'Séoul'], ['la Thaïlande', 'Bangkok'], ['le Kenya', 'Nairobi'], ['le Sénégal', 'Dakar'], ['la Hongrie', 'Budapest'], ['la République tchèque', 'Prague']];
const CAPS = CAP.map((x) => x[1]);
CAP.forEach(([p, c]) => add('Quelle est la capitale ' + de(p) + ' ?', c, CAPS, c + ' est la capitale ' + de(p), /France|Italie|Espagne|Allemagne|Royaume|Belgique/.test(p) ? 3 : 4));

const BABY = [['du chat', 'le chaton'], ['du chien', 'le chiot'], ['de la vache', 'le veau'], ['du cheval', 'le poulain'], ['du mouton', 'l’agneau'], ['de la poule', 'le poussin'], ['du cochon', 'le porcelet'], ['de la chèvre', 'le chevreau'], ['du lapin', 'le lapereau'], ['du cerf', 'le faon'], ['de l’âne', 'l’ânon'], ['du lion', 'le lionceau'], ['de l’ours', 'l’ourson'], ['du loup', 'le louveteau'], ['du renard', 'le renardeau'], ['du canard', 'le caneton'], ['de l’oie', 'l’oison'], ['de l’éléphant', 'l’éléphanteau'], ['de la baleine', 'le baleineau'], ['du kangourou', 'le bébé kangourou, le joey']].slice(0, 19);
const BB = BABY.map((x) => x[1]);
BABY.forEach(([a, b]) => add('Comment s’appelle le petit ' + a + ' ?', cap1(b), BB.map(cap1), 'Le petit ' + a + ' est ' + b, 3));

const DIET = [['la vache', 'de l’herbe'], ['le lapin', 'des carottes'], ['le panda', 'du bambou'], ['le singe', 'des bananes'], ['l’écureuil', 'des noisettes'], ['la girafe', 'des feuilles d’arbre'], ['le koala', 'des feuilles d’eucalyptus']];
const DD = DIET.map((x) => x[1]);
DIET.forEach(([a, f]) => add('Que mange ' + a + ' ?', cap1(f), DD.map(cap1), cap1(a) + ' mange ' + f, 3));

const CONT = [['la France', 'l’Europe'], ['le Japon', 'l’Asie'], ['l’Égypte', 'l’Afrique'], ['le Brésil', 'l’Amérique du Sud'], ['le Canada', 'l’Amérique du Nord'], ['l’Australie', 'l’Océanie'], ['l’Inde', 'l’Asie'], ['le Maroc', 'l’Afrique'], ['l’Italie', 'l’Europe'], ['la Chine', 'l’Asie'], ['le Mexique', 'l’Amérique du Nord'], ['l’Argentine', 'l’Amérique du Sud'], ['le Kenya', 'l’Afrique'], ['la Norvège', 'l’Europe'], ['les États-Unis', 'l’Amérique du Nord'], ['la Thaïlande', 'l’Asie']];
const CC = ['l’Europe', 'l’Asie', 'l’Afrique', 'l’Amérique du Sud', 'l’Amérique du Nord', 'l’Océanie'];
CONT.forEach(([p, c]) => add('Sur quel continent se trouve ' + p + ' ?', cap1(c), CC.map(cap1), cap1(p) + ' fait partie de ' + c, 4));

const OPP = [['grand', 'petit'], ['chaud', 'froid'], ['jour', 'nuit'], ['haut', 'bas'], ['lourd', 'léger'], ['rapide', 'lent'], ['joyeux', 'triste'], ['ouvert', 'fermé'], ['plein', 'vide'], ['sec', 'mouillé'], ['dur', 'mou'], ['fort', 'faible'], ['propre', 'sale'], ['jeune', 'vieux'], ['riche', 'pauvre'], ['long', 'court'], ['avant', 'après'], ['beau', 'laid'], ['gros', 'mince'], ['doux', 'rugueux'], ['monter', 'descendre'], ['entrer', 'sortir']];
const OO = OPP.map((x) => x[1]);
OPP.forEach(([a, b]) => add('Quel est le contraire de « ' + a + ' » ?', b, OO, 'Le contraire de « ' + a + ' » est « ' + b + ' »', 3));

const EN = [['chat', 'cat'], ['chien', 'dog'], ['maison', 'house'], ['pomme', 'apple'], ['eau', 'water'], ['livre', 'book'], ['soleil', 'sun'], ['lune', 'moon'], ['rouge', 'red'], ['bleu', 'blue'], ['vert', 'green'], ['jaune', 'yellow'], ['noir', 'black'], ['blanc', 'white'], ['école', 'school'], ['ami', 'friend'], ['merci', 'thank you'], ['bonjour', 'hello'], ['oiseau', 'bird'], ['poisson', 'fish'], ['lait', 'milk'], ['pain', 'bread'], ['voiture', 'car'], ['arbre', 'tree'], ['fleur', 'flower'], ['étoile', 'star'], ['main', 'hand'], ['tête', 'head'], ['un', 'one'], ['deux', 'two'], ['trois', 'three'], ['quatre', 'four'], ['cinq', 'five']];
const EE = EN.map((x) => x[1]);
EN.forEach(([f, e]) => add('Comment dit-on « ' + f + ' » en anglais ?', e, EE, 'En anglais, « ' + f + ' » se dit « ' + e + ' »', 4));

const near = (n) => { const s = new Set(); while (s.size < 3) { const d = [1, 2, 3, 10, -1, -2, -3, -10][(rnd() * 8) | 0], v = n + d; if (v > 0 && v !== n) s.add(v); } return [...s].map(String); };
for (let a = 2; a <= 9; a++) for (let b = a; b <= 9; b++) { TIER.set(a + ' × ' + b + ' = ' + a * b, 4); gens.push(() => ['Combien font ' + a + ' × ' + b + ' ?', String(a * b)].concat(near(a * b)).concat([a + ' × ' + b + ' = ' + a * b])); }
for (let a = 6; a <= 12; a++) for (let b = a; b <= 12; b++) { TIER.set(a + ' + ' + b + ' = ' + (a + b), 3); gens.push(() => ['Combien font ' + a + ' + ' + b + ' ?', String(a + b)].concat(near(a + b)).concat([a + ' + ' + b + ' = ' + (a + b)])); }

const HAND = `Quelle planète est surnommée la planète rouge ?|Mars|Vénus|Jupiter|Mercure|Mars est surnommée la planète rouge
Quelle est la plus grande planète du système solaire ?|Jupiter|La Terre|Mars|Vénus|Jupiter est la plus grande planète du système solaire
Quelle planète a de grands anneaux ?|Saturne|Mars|Mercure|Vénus|Saturne est la planète aux grands anneaux
Combien y a-t-il de planètes dans le système solaire ?|8|7|9|10|Il y a huit planètes dans le système solaire
Quel est l’animal terrestre le plus rapide ?|Le guépard|Le lion|L’éléphant|Le cheval|Le guépard est l’animal terrestre le plus rapide
Quel est le plus grand animal du monde ?|La baleine bleue|L’éléphant|La girafe|Le requin|La baleine bleue est le plus grand animal du monde
Combien de cœurs a une pieuvre ?|3|1|2|8|Une pieuvre a trois cœurs
Quel animal porte son petit dans une poche ?|Le kangourou|Le lion|Le chat|L’ours|Le kangourou porte son petit dans une poche
Quel animal dort la tête en bas ?|La chauve-souris|Le chat|La vache|Le cheval|La chauve-souris dort la tête en bas
Quel est le seul mammifère qui vole vraiment ?|La chauve-souris|L’écureuil|Le chat|Le lapin|La chauve-souris est le seul mammifère qui vole vraiment
Quel oiseau ne vole pas et vit dans le froid ?|Le manchot|Le moineau|Le pigeon|L’aigle|Le manchot est un oiseau qui ne vole pas
Combien de pattes a un insecte ?|6|4|8|10|Un insecte a six pattes
Quel organe nous permet de respirer ?|Les poumons|Le cœur|L’estomac|Le foie|Les poumons nous permettent de respirer
Quel organe pompe le sang ?|Le cœur|Les poumons|Le foie|L’estomac|Le cœur pompe le sang dans le corps
Combien de dents a un adulte ?|32|20|28|40|Un adulte a trente-deux dents
Combien d’os a un adulte ?|206|100|50|500|Un adulte a deux cent six os
Avec quoi entend-on ?|Les oreilles|Les yeux|Le nez|Les mains|On entend avec les oreilles
Avec quoi voit-on ?|Les yeux|Les oreilles|Le nez|Les pieds|On voit avec les yeux
Quel est le plus long os du corps ?|Le fémur|Le crâne|Un doigt|Une côte|Le fémur est le plus long os du corps
Quel gaz les plantes absorbent-elles ?|Le gaz carbonique|L’oxygène|L’hélium|Le sucre|Les plantes absorbent le gaz carbonique
Comment s’appelle l’eau à l’état solide ?|La glace|La vapeur|La pluie|Le nuage|L’eau à l’état solide s’appelle la glace
Comment s’appelle l’eau à l’état de gaz ?|La vapeur|La glace|La neige|La rosée|L’eau à l’état de gaz s’appelle la vapeur
Quelle force nous attire vers le sol ?|La gravité|Le vent|Le bruit|La lumière|La gravité nous attire vers le sol
Quel est le plus long fleuve de France ?|La Loire|La Seine|Le Rhône|La Garonne|La Loire est le plus long fleuve de France
Quelle est la plus haute montagne du monde ?|L’Everest|Le Mont Blanc|Le Kilimandjaro|Le mont Fuji|L’Everest est la plus haute montagne du monde
Quelle est la plus haute montagne de France ?|Le Mont Blanc|Le Vercors|Le Puy de Dôme|Le Ventoux|Le Mont Blanc est la plus haute montagne de France
Quel est le plus grand désert chaud du monde ?|Le Sahara|Le Gobi|La Vallée de la Mort|Le Kalahari|Le Sahara est le plus grand désert chaud du monde
Dans quel pays vivent les kangourous ?|En Australie|Au Canada|En Chine|Au Brésil|Les kangourous vivent en Australie
Dans quel pays se trouve la tour de Pise ?|En Italie|En France|En Grèce|En Espagne|La tour de Pise se trouve en Italie
Dans quelle ville se trouve la tour Eiffel ?|À Paris|À Lyon|À Rome|À Londres|La tour Eiffel se trouve à Paris
Dans quel pays se trouvent les pyramides de Gizeh ?|En Égypte|En Chine|Au Mexique|En Inde|Les pyramides de Gizeh se trouvent en Égypte
Quel pays a la forme d’une botte ?|L’Italie|La Suisse|La Belgique|La Norvège|L’Italie a la forme d’une botte
Combien y a-t-il d’océans sur Terre ?|5|3|4|9|Il y a cinq océans sur Terre
Qui a peint la Joconde ?|Léonard de Vinci|Picasso|Van Gogh|Monet|La Joconde a été peinte par Léonard de Vinci
Qui a écrit « Le Petit Prince » ?|Antoine de Saint-Exupéry|Victor Hugo|Molière|Jules Verne|Le Petit Prince a été écrit par Antoine de Saint-Exupéry
Qui a écrit « Les Misérables » ?|Victor Hugo|Molière|Jules Verne|Voltaire|Les Misérables a été écrit par Victor Hugo
Qui a écrit « Vingt mille lieues sous les mers » ?|Jules Verne|Victor Hugo|Molière|Voltaire|Vingt mille lieues sous les mers a été écrit par Jules Verne
Quel savant français a mis au point le vaccin contre la rage ?|Louis Pasteur|Pierre Curie|Gustave Eiffel|Napoléon|Louis Pasteur a mis au point le vaccin contre la rage
Qui fut le premier homme à marcher sur la lune ?|Neil Armstrong|Youri Gagarine|Christophe Colomb|Napoléon|Neil Armstrong fut le premier homme à marcher sur la lune
Qui fut le premier homme dans l’espace ?|Youri Gagarine|Neil Armstrong|Thomas Pesquet|Louis Pasteur|Youri Gagarine fut le premier homme dans l’espace
En quelle année l’homme a-t-il marché sur la lune ?|1969|1859|1979|1999|L’homme a marché sur la lune en 1969
Quel roi de France était surnommé le Roi-Soleil ?|Louis XIV|Louis XVI|Napoléon|Henri IV|Louis XIV était surnommé le Roi-Soleil
En quelle année la Révolution française a-t-elle commencé ?|1789|1492|1815|1914|La Révolution française a commencé en 1789
Quel jour est la fête nationale en France ?|Le 14 juillet|Le 1er janvier|Le 25 décembre|Le 11 novembre|La fête nationale française est le 14 juillet
Quel jour fête-t-on Noël ?|Le 25 décembre|Le 1er janvier|Le 14 février|Le 31 octobre|On fête Noël le 25 décembre
Combien y a-t-il de joueurs sur le terrain dans une équipe de football ?|11|9|7|15|Une équipe de football a onze joueurs sur le terrain
Quel sport se joue avec une raquette et une balle jaune ?|Le tennis|Le rugby|La natation|Le judo|Au tennis, on joue avec une raquette et une balle jaune
Quelle couleur obtient-on en mélangeant du rouge et du jaune ?|Orange|Vert|Violet|Marron|Le rouge et le jaune font de l’orange
Quelle couleur obtient-on en mélangeant du rouge et du bleu ?|Violet|Vert|Orange|Jaune|Le rouge et le bleu font du violet
Combien y a-t-il de notes dans la gamme ?|7|5|9|12|Il y a sept notes dans la gamme
Quel instrument a des touches noires et blanches ?|Le piano|La guitare|La flûte|Le tambour|Le piano a des touches noires et blanches
Combien de cordes a une guitare classique ?|6|4|2|8|Une guitare classique a six cordes
Combien de cordes a un violon ?|4|6|2|8|Un violon a quatre cordes
Quelle langue parle-t-on au Brésil ?|Le portugais|L’espagnol|Le français|L’anglais|Au Brésil, on parle portugais
Quelle langue parle-t-on en Espagne ?|L’espagnol|L’italien|Le portugais|Le russe|En Espagne, on parle espagnol
Quelle langue parle-t-on en Allemagne ?|L’allemand|L’anglais|Le suédois|Le polonais|En Allemagne, on parle allemand
Quelle monnaie utilise-t-on en France ?|L’euro|Le dollar|La livre|Le yen|En France, on paie avec des euros
Combien de centimes y a-t-il dans un euro ?|100|10|50|1000|Un euro vaut cent centimes
Combien de centimètres y a-t-il dans un mètre ?|100|10|1000|50|Un mètre fait cent centimètres
Combien de mètres y a-t-il dans un kilomètre ?|1000|100|10|10000|Un kilomètre fait mille mètres
Combien de grammes y a-t-il dans un kilogramme ?|1000|100|10|500|Un kilogramme pèse mille grammes
Combien de secondes y a-t-il dans une minute ?|60|100|30|24|Une minute dure soixante secondes
Combien de jours y a-t-il dans une année normale ?|365|360|366|300|Une année normale a trois cent soixante-cinq jours
Quel est le premier mois de l’année ?|Janvier|Février|Mars|Décembre|Janvier est le premier mois de l’année
Quel est le dernier mois de l’année ?|Décembre|Novembre|Janvier|Juin|Décembre est le dernier mois de l’année
Quel jour vient après le lundi ?|Le mardi|Le mercredi|Le dimanche|Le jeudi|Le mardi vient après le lundi
Quel jour vient avant le dimanche ?|Le samedi|Le lundi|Le mardi|Le vendredi|Le samedi vient avant le dimanche
Quelle est la saison la plus chaude ?|L’été|L’hiver|L’automne|Le printemps|L’été est la saison la plus chaude
Quelle est la saison la plus froide ?|L’hiver|L’été|Le printemps|L’automne|L’hiver est la saison la plus froide
En quelle saison les feuilles tombent-elles ?|En automne|Au printemps|En été|Jamais|Les feuilles tombent en automne
Sur quel arbre pousse le gland ?|Le chêne|Le pin|Le pommier|Le palmier|Le gland est le fruit du chêne
Quel animal construit des barrages ?|Le castor|Le chat|Le lion|Le chien|Le castor construit des barrages
Quel animal peut changer de couleur ?|Le caméléon|Le chien|La vache|Le cheval|Le caméléon peut changer de couleur
Quel animal a une trompe ?|L’éléphant|Le lion|Le chat|La girafe|L’éléphant a une trompe
Quel animal a des rayures noires et blanches ?|Le zèbre|Le lion|Le cheval|La vache|Le zèbre a des rayures noires et blanches
Quel animal a une carapace ?|La tortue|Le chat|Le lapin|Le poisson|La tortue a une carapace
Quel animal tisse une toile ?|L’araignée|La fourmi|Le chat|L’abeille|L’araignée tisse une toile
Quel animal est très lent et vit dans les arbres ?|Le paresseux|Le guépard|Le lion|Le chien|Le paresseux est très lent et vit dans les arbres
Quel animal laisse une trace de bave brillante ?|L’escargot|Le chat|Le chien|L’oiseau|L’escargot laisse une trace de bave brillante
Où vivent les ours polaires ?|Au pôle Nord|Au pôle Sud|Dans le désert|Dans la jungle|Les ours polaires vivent au pôle Nord
Qui soigne les animaux ?|Le vétérinaire|Le boulanger|Le pompier|Le facteur|Le vétérinaire soigne les animaux
Qui éteint les incendies ?|Le pompier|Le boulanger|Le facteur|Le pilote|Le pompier éteint les incendies
Qui fait le pain ?|Le boulanger|Le pompier|Le facteur|Le pilote|Le boulanger fait le pain
Qui apporte le courrier ?|Le facteur|Le boulanger|Le pompier|Le pilote|Le facteur apporte le courrier
Qui pilote un avion ?|Le pilote|Le facteur|Le boulanger|Le pompier|Le pilote conduit l’avion
Combien de côtés a un hexagone ?|6|5|8|7|Un hexagone a six côtés
Combien de côtés a un pentagone ?|5|6|4|8|Un pentagone a cinq côtés
Combien de côtés a un octogone ?|8|6|10|5|Un octogone a huit côtés
Combien de côtés a un rectangle ?|4|3|5|6|Un rectangle a quatre côtés
Quelle forme n’a aucun côté ?|Le cercle|Le carré|Le triangle|Le rectangle|Le cercle n’a aucun côté
Combien de faces a un cube ?|6|4|8|12|Un cube a six faces
Quel nombre vient après 99 ?|100|101|90|999|Après quatre-vingt-dix-neuf vient cent
Quelle est la moitié de 10 ?|5|2|20|1|La moitié de dix est cinq
Quel est le double de 6 ?|12|8|3|16|Le double de six est douze`.split('\n').map((l) => l.split('|'));
// Âge minimal des questions écrites à la main : simples (enfant), école (ado), savoirs pointus (adulte).
const EASY = /^(Avec quoi|Quel animal (fait|a une trompe|a des rayures|a une carapace|construit)|Qui (soigne|éteint|fait|apporte|pilote)|Quelle est la saison|Quel jour vient|Quel est le (premier|dernier) mois|Combien de côtés a un (rectangle|triangle)|Combien de cordes|Quel instrument|Dans quelle ville se trouve la tour Eiffel|Quel jour fête-t-on|Quelle couleur obtient|Quel est le double|Quelle est la moitié|Quelle forme|Combien de faces|Où vivent les ours|Quel organe|Combien de pattes a un insecte|Quel animal (porte|dort|tisse|laisse))/;
const HARD = /année|Qui a (écrit|peint)|savant|Combien d’os|Combien de dents|gaz|Révolution|Roi|roi de France|premier homme|plus long os|gravité|plus long fleuve|Combien de cœurs|Mars|planète|Louis/;
HAND.forEach((h) => { TIER.set(h[5], EASY.test(h[0]) ? 3 : HARD.test(h[0]) ? 5 : 4); gens.push(() => h); });
module.exports = { gens, TIER };
