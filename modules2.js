'use strict';
// Modules supplémentaires du carnet. Chaque ligne : question|bonne réponse[|faux 1|faux 2…]
// (sans faux explicites, les mauvaises réponses viennent des autres bonnes réponses de la même leçon).
const Q = (q, ask, ch) => ({ q, ask, ch });
const sh = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
function lesson(id, name, e, ask, text) {
  const rows = text.trim().split('\n').map((l) => l.split('|').map((x) => x.trim()));
  const goods = rows.map((r) => r[1]);
  const qs = rows.map((r) => {
    let wrong = r.slice(2);
    if (wrong.length < 2) wrong = wrong.concat(sh(goods.filter((g) => g !== r[1] && !wrong.includes(g))).slice(0, 2 - wrong.length));
    return Q(r[0], ask, [r[1]].concat(wrong.slice(0, 3)));
  });
  return { id, name, e, qs };
}
const mod = (id, name, e, minLevel, needs, lessons) => Object.assign({ id, name, e, minLevel }, needs ? { needs } : {}, { lessons });
const V1 = { module: 'vocab', lessons: 1, label: 'Apprends d’abord une leçon de Vocabulaire' };
const V2 = { module: 'vocab', lessons: 2, label: 'Apprends 2 leçons de Vocabulaire' };

module.exports = [
  mod('nature', 'Nature', '🌳', 3, null, [
    lesson('sons', 'Les cris des animaux', '📢', 'Quel animal fait ce bruit ?', `
Miaou|Le chat
Ouaf|Le chien
Meuh|La vache
Bêê|Le mouton
Cocorico|Le coq
Coin-coin|Le canard
Hi-han|L’âne
Groin groin|Le cochon`),
    lesson('petits', 'Les bébés animaux', '🍼', 'Comment s’appelle le petit ?', `
🐱|Le chaton
🐶|Le chiot
🐮|Le veau
🐴|Le poulain
🐑|L’agneau
🐔|Le poussin
🐷|Le porcelet`),
    lesson('habitats', 'Où vivent-ils ?', '🏞️', 'Où vit cet animal ?', `
🐟|Dans l’eau|Dans le ciel|Dans un terrier
🐦|Dans un nid|Dans l’eau|Dans une grotte
🐰|Dans un terrier|Dans un nid|Dans l’océan
🐝|Dans une ruche|Dans l’eau|Dans un terrier
🐧|Sur la banquise|Dans le désert|Dans la jungle
🐪|Dans le désert|Sur la banquise|Dans la mer`),
    lesson('insectes', 'Les petites bêtes', '🐞', 'Quelle est cette petite bête ?', `
🐞|Une coccinelle|Une fourmi|Une abeille
🐝|Une abeille|Une mouche|Une coccinelle
🐜|Une fourmi|Une abeille|Un papillon
🦋|Un papillon|Une fourmi|Une mouche
🕷️|Une araignée|Une fourmi|Un papillon
🐌|Un escargot|Une araignée|Une abeille`),
    lesson('plantes', 'Les plantes', '🌻', 'Comment s’appelle ceci ?', `
🌹|Une rose
🌻|Un tournesol
🌲|Un sapin
🍄|Un champignon
🌵|Un cactus
🌴|Un palmier
🌷|Une tulipe`)]),

  mod('corps', 'Le corps', '🧍', 3, null, [
    lesson('parties', 'Les parties du corps', '🖐️', 'Comment s’appelle cette partie du corps ?', `
👁️|L’œil|Le nez|La main
👃|Le nez|L’oreille|Le pied
👂|L’oreille|L’œil|La bouche
👄|La bouche|Le nez|Le genou
✋|La main|Le pied|L’oreille
🦶|Le pied|La main|Le nez
🦵|La jambe|Le bras|La tête`),
    lesson('sens', 'Les cinq sens', '👃', 'Avec quoi fait-on cela ?', `
Voir|Les yeux|Les oreilles|Le nez
Entendre|Les oreilles|Les yeux|Les mains
Sentir une odeur|Le nez|Les pieds|Les yeux
Goûter|La langue|Les oreilles|Les mains
Toucher|La peau|Les yeux|Le nez`),
    lesson('sante', 'Rester en forme', '💪', 'Que faut-il faire ?', `
Après les toilettes, je me lave…|Les mains|Les oreilles|Les cheveux
Pour avoir des dents propres, je…|Me brosse les dents|Mange des bonbons|Dors
Le soir, pour être en forme, je…|Dors bien|Regarde l’écran|Cours
Pour grandir, je mange…|Des fruits et des légumes|Seulement des bonbons|Rien
Quand il fait très chaud, je bois…|De l’eau|Du soda uniquement|Rien`)]),

  mod('maison', 'La maison', '🏠', 3, null, [
    lesson('pieces', 'Les pièces', '🚪', 'Dans quelle pièce est-on ?', `
Je dors|La chambre|La cuisine|Le jardin
Je fais cuire le repas|La cuisine|La chambre|La salle de bain
Je prends mon bain|La salle de bain|Le salon|La cuisine
Je regarde la télé|Le salon|La salle de bain|Le garage
Je joue dehors|Le jardin|La chambre|La cuisine
Je gare la voiture|Le garage|Le salon|La chambre`),
    lesson('objets', 'Les objets', '🪑', 'Comment s’appelle cet objet ?', `
🛏️|Un lit
🪑|Une chaise
🚪|Une porte
🪟|Une fenêtre
💡|Une lampe
🔑|Une clé
🛋️|Un canapé
🧸|Une peluche`),
    lesson('cuisineobj', 'Dans la cuisine', '🍴', 'À quoi sert cet objet ?', `
🍴|Manger|Dormir|Écrire
🥄|Manger la soupe|Couper|Se laver
🔪|Couper|Dormir|Jouer
🍽️|Poser la nourriture|Dormir|Écrire
🥤|Boire|Couper|Dormir
🧊|Garder au froid|Faire chaud|Dormir`)]),

  mod('emotions', 'Les émotions', '😊', 3, null, [
    lesson('visages', 'Les visages', '😀', 'Quelle émotion montre ce visage ?', `
😀|La joie|La colère|La peur
😢|La tristesse|La joie|La surprise
😡|La colère|La tristesse|La joie
😱|La peur|La joie|Le sommeil
😴|La fatigue|La colère|La joie
😮|La surprise|La tristesse|La colère`),
    lesson('situations', 'Comment je me sens ?', '💭', 'Comment se sent-on ?', `
Quand j’ai un cadeau, je suis…|Content|Triste|Fâché
Quand je perds mon doudou, je suis…|Triste|Content|Surpris
Quand quelqu’un me pousse, je suis…|Fâché|Content|Fatigué
Quand j’ai sommeil, je suis…|Fatigué|Joyeux|Fâché
Dans le noir, parfois, j’ai…|Peur|Faim|Chaud
Quand j’ai bien joué, je suis…|Fier|Triste|Fâché`),
    lesson('gentil', 'Être gentil', '🤝', 'Que fait-on de gentil ?', `
Un ami est triste. Je…|Lui fais un câlin|Me moque de lui|Pars sans rien dire
J’ai reçu un bonbon. Je…|Le partage|Le cache|Le jette
Je bouscule quelqu’un. Je dis…|Pardon|Rien|Tant pis
On me rend service. Je dis…|Merci|Rien|Non
Je rencontre quelqu’un. Je dis…|Bonjour|Rien|Va-t’en`)]),

  mod('formes', 'Formes et tailles', '🔷', 4, null, [
    lesson('geo', 'Les formes', '⚪', 'Comment s’appelle cette forme ?', `
⚪|Un cercle|Un carré|Un triangle
🟦|Un carré|Un cercle|Un triangle
🔺|Un triangle|Un carré|Un cercle
⭐|Une étoile|Un cercle|Un carré
❤️|Un cœur|Un carré|Un triangle
🥚|Un ovale|Un carré|Un triangle`),
    lesson('tailles', 'Grand ou petit ?', '📏', 'Lequel est le plus grand ?', `
🐘 ou 🐭|L’éléphant|La souris
🏠 ou 🚪|La maison|La porte
🌳 ou 🌼|L’arbre|La fleur
🐋 ou 🐟|La baleine|Le poisson
🚌 ou 🚲|Le bus|Le vélo
🏔️ ou 🪨|La montagne|Le caillou`),
    lesson('couleursmix', 'Mélanger les couleurs', '🎨', 'Quelle couleur obtient-on ?', `
Bleu + jaune|Vert|Rouge|Noir
Rouge + jaune|Orange|Vert|Bleu
Rouge + bleu|Violet|Vert|Jaune
Rouge + blanc|Rose|Noir|Vert
Noir + blanc|Gris|Rose|Orange`)]),

  mod('transports', 'Les transports', '🚗', 4, null, [
    lesson('vehicules', 'Les véhicules', '🚌', 'Comment s’appelle ce véhicule ?', `
🚗|Une voiture
🚌|Un bus
🚲|Un vélo
✈️|Un avion
🚂|Un train
🚢|Un bateau
🚁|Un hélicoptère
🚀|Une fusée`),
    lesson('milieux', 'Terre, mer, ciel', '🌍', 'Où roule, navigue ou vole-t-il ?', `
✈️|Dans le ciel|Sur la mer|Sur la route
🚢|Sur la mer|Dans le ciel|Sur des rails
🚂|Sur des rails|Sur la mer|Dans le ciel
🚗|Sur la route|Dans le ciel|Sur la mer
🚀|Dans l’espace|Sur la route|Sur des rails`),
    lesson('route', 'La route', '🚦', 'Que faire ?', `
Feu rouge|Je m’arrête|Je passe|Je cours
Feu vert|Je peux passer|Je m’arrête|Je dors
En voiture, je mets…|Ma ceinture|Mon chapeau|Mes gants
Pour traverser, je regarde…|À gauche et à droite|Le ciel|Mes pieds
Je traverse sur…|Le passage piéton|L’autoroute|Les rails`)]),

  mod('cuisine', 'Le goût', '🍳', 4, null, [
    lesson('legumes', 'Les légumes', '🥕', 'Comment s’appelle ce légume ?', `
🥕|La carotte
🍅|La tomate
🥔|La pomme de terre
🌽|Le maïs
🥦|Le brocoli
🍆|L’aubergine
🧅|L’oignon
🥒|Le concombre`),
    lesson('repas', 'Les repas', '🥐', 'Quel repas est-ce ?', `
Je mange à 7 heures du matin|Le petit-déjeuner|Le dîner|Le goûter
Je mange vers midi|Le déjeuner|Le petit-déjeuner|Le dîner
Je mange après l’école|Le goûter|Le déjeuner|Le petit-déjeuner
Je mange avant de dormir|Le dîner|Le goûter|Le déjeuner`),
    lesson('gouts', 'Les goûts', '👅', 'Quel goût a-t-il ?', `
🍋|Acide|Sucré|Salé
🍬|Sucré|Acide|Salé
🧂|Salé|Sucré|Acide
🍫|Sucré|Salé|Acide
🧊|Froid|Chaud|Salé`)]),

  mod('metiers', 'Les métiers', '👩‍🚒', 5, V1, [
    lesson('quifait', 'Qui fait quoi ?', '🧑‍🔧', 'Quel est ce métier ?', `
Il soigne les malades|Le médecin|Le boulanger|Le pilote
Il éteint le feu|Le pompier|Le facteur|Le cuisinier
Elle enseigne aux enfants|La maîtresse|La pilote|La fermière
Il livre le courrier|Le facteur|Le pompier|Le médecin
Elle conduit un avion|La pilote|La maîtresse|La boulangère
Il fait le pain|Le boulanger|Le facteur|Le pompier
Il arrête les voleurs|Le policier|Le boulanger|Le médecin`),
    lesson('outils', 'Les outils', '🔨', 'Qui utilise cela ?', `
🩺|Le médecin|Le boulanger|Le peintre
🚒|Le pompier|Le facteur|Le médecin
🖌️|Le peintre|Le pompier|Le pilote
🔨|Le menuisier|Le facteur|Le médecin
🧑‍🍳 et casserole|Le cuisinier|Le peintre|Le pilote
🚜|Le fermier|Le pilote|Le médecin`),
    lesson('lieux', 'Où travaillent-ils ?', '🏢', 'Où travaille cette personne ?', `
Le médecin|À l’hôpital|À la boulangerie|À l’école
Le boulanger|À la boulangerie|À l’hôpital|Au cirque
La maîtresse|À l’école|À l’hôpital|À la boulangerie
Le pompier|À la caserne|À l’école|À la boulangerie
Le fermier|À la ferme|À l’hôpital|À la caserne`)]),

  mod('temps', 'Le temps', '⏰', 5, V1, [
    lesson('jours', 'Les jours', '📅', 'Quel jour ?', `
Le jour après lundi|Mardi|Mercredi|Dimanche
Le jour après mardi|Mercredi|Jeudi|Lundi
Le jour après mercredi|Jeudi|Mardi|Samedi
Le jour après jeudi|Vendredi|Samedi|Mercredi
Le jour après vendredi|Samedi|Dimanche|Jeudi
Le jour après samedi|Dimanche|Lundi|Vendredi
Le jour après dimanche|Lundi|Samedi|Mardi`),
    lesson('mois', 'Les mois', '🗓️', 'Quel mois ?', `
Le premier mois de l’année|Janvier|Février|Décembre
Le mois après janvier|Février|Mars|Décembre
Le mois de Noël|Décembre|Novembre|Janvier
Le mois après juin|Juillet|Août|Mai
Le mois avant octobre|Septembre|Novembre|Août
Le mois du 1er mai|Mai|Avril|Juin`),
    lesson('saisons', 'Les saisons', '🍂', 'Quelle saison ?', `
Les fleurs poussent|Le printemps|L’hiver|L’automne
On va à la plage|L’été|L’hiver|L’automne
Les feuilles tombent|L’automne|Le printemps|L’été
Il neige|L’hiver|L’été|Le printemps
Les vacances d’été arrivent|L’été|L’hiver|L’automne`),
    lesson('heures', 'L’heure', '🕐', 'Combien y a-t-il…', `
De minutes dans une heure ?|60|30|100
D’heures dans un jour ?|24|12|60
De jours dans une semaine ?|7|5|10
De mois dans une année ?|12|10|7
De secondes dans une minute ?|60|100|24`)]),

  mod('sport', 'Le sport', '⚽', 6, null, [
    lesson('ballons', 'Quel sport ?', '🏀', 'Quel sport est-ce ?', `
⚽|Le football
🏀|Le basket
🎾|Le tennis
🏊|La natation
🚴|Le cyclisme
🥋|Le judo
🏉|Le rugby
⛷️|Le ski`),
    lesson('regles', 'Les règles', '📣', 'Réponds juste', `
Au football, on marque avec…|Le pied|Une raquette|Un bâton
Au tennis, on frappe avec…|Une raquette|Le pied|Un casque
En natation, on nage dans…|Une piscine|Un stade|Une forêt
Au basket, on lance dans…|Un panier|Un filet de pêche|Un but
Combien de joueurs dans une équipe de foot sur le terrain ?|11|5|15
Avant un sport, on fait…|Un échauffement|Une sieste|Un gros repas`),
    lesson('olympiques', 'Les Jeux olympiques', '🥇', 'Réponds juste', `
Combien d’anneaux olympiques ?|5|4|7
Médaille du premier|L’or|L’argent|Le bronze
Médaille du deuxième|L’argent|L’or|Le bronze
Médaille du troisième|Le bronze|L’or|L’argent
Tous les combien d’années ont lieu les Jeux ?|4 ans|2 ans|10 ans`)]),

  mod('musique', 'La musique', '🎵', 6, null, [
    lesson('instruments', 'Les instruments', '🎹', 'Quel instrument est-ce ?', `
🎹|Le piano
🎸|La guitare
🥁|La batterie
🎺|La trompette
🎻|Le violon
🪗|L’accordéon
🎷|Le saxophone`),
    lesson('familles', 'Souffler, frapper, gratter', '🎶', 'Comment joue-t-on ?', `
La flûte|On souffle|On frappe|On tire
Le tambour|On frappe|On souffle|On gratte
La guitare|On gratte les cordes|On souffle|On frappe
Le piano|On appuie sur les touches|On souffle|On gratte
Le violon|On frotte avec un archet|On souffle|On frappe`),
    lesson('notes', 'Les notes', '🎼', 'Réponds juste', `
Combien de notes dans la gamme ?|7|5|12
La première note|Do|Si|La
La note après do|Ré|Mi|Si
La dernière note de la gamme|Si|Do|Fa
Une personne qui chante|Un chanteur|Un pilote|Un peintre`)]),

  mod('francais', 'Français', '📖', 7, V2, [
    lesson('contraires', 'Les contraires', '↔️', 'Quel est le contraire ?', `
Grand|Petit|Gros|Long
Chaud|Froid|Tiède|Sec
Jour|Nuit|Soir|Matin
Haut|Bas|Droite|Loin
Ouvert|Fermé|Vide|Plein
Rapide|Lent|Fort|Doux
Joyeux|Triste|Fâché|Calme`),
    lesson('pluriel', 'Un ou plusieurs ?', '🔢', 'Mets au pluriel', `
Un chat → des…|Chats|Chat|Chates
Un cheval → des…|Chevaux|Chevals|Chevaus
Un animal → des…|Animaux|Animals|Animales
Un bijou → des…|Bijoux|Bijous|Bijoues
Un nez → des…|Nez|Nezs|Nezes
Un oiseau → des…|Oiseaux|Oiseaus|Oiseaues`),
    lesson('genre', 'Le ou la ?', '🅰️', 'Quel mot va avec… ?', `
… maison|La|Le|Un
… soleil|Le|La|Une
… lune|La|Le|Un
… livre|Le|La|Une
… table|La|Le|Un
… arbre|L’|La|Les`),
    lesson('rimes', 'Les rimes', '🎤', 'Quel mot rime avec… ?', `
Chat|Plat|Bleu|Rond
Maison|Raison|Pomme|Lune
Soleil|Abeille|Lune|Chat
Lune|Prune|Soleil|Pain
Roi|Toi|Lune|Chat
Bateau|Gâteau|Maison|Soleil`)]),

  mod('calcul', 'Calcul', '🧮', 7, { module: 'maths', lessons: 1, label: 'Apprends d’abord une leçon de Maths' }, [
    lesson('soustraire', 'Les soustractions', '➖', 'Combien font…', `
5 − 2|3|2|4
6 − 1|5|4|7
8 − 3|5|4|6
9 − 4|5|6|4
10 − 5|5|4|6
7 − 7|0|1|7
10 − 3|7|6|8`),
    lesson('doubles', 'Doubles et moitiés', '✌️', 'Combien font…', `
Le double de 3|6|5|9
Le double de 5|10|8|12
Le double de 8|16|14|18
La moitié de 8|4|3|6
La moitié de 12|6|4|8
La moitié de 20|10|5|15`),
    lesson('tables', 'Table de 2, 5 et 10', '✖️', 'Combien font…', `
2 × 3|6|5|8
2 × 7|14|12|16
5 × 2|10|7|12
5 × 6|30|25|35
10 × 4|40|14|44
10 × 10|100|20|1000`),
    lesson('comparer', 'Plus grand, plus petit', '⚖️', 'Quel nombre est le plus grand ?', `
3 ou 8|8|3
12 ou 9|12|9
25 ou 52|52|25
100 ou 99|100|99
7 ou 70|70|7
48 ou 84|84|48`)]),

  mod('geo', 'Géographie', '🗺️', 8, V2, [
    lesson('capitales', 'Les capitales', '🏙️', 'Quelle est la capitale de ce pays ?', `
La France|Paris|Rome|Madrid
L’Italie|Rome|Paris|Berlin
L’Espagne|Madrid|Lisbonne|Rome
L’Allemagne|Berlin|Vienne|Paris
Le Royaume-Uni|Londres|Dublin|Paris
Le Portugal|Lisbonne|Madrid|Rome
La Belgique|Bruxelles|Paris|Amsterdam
Le Japon|Tokyo|Pékin|Séoul`),
    lesson('continents', 'Les continents', '🌍', 'Sur quel continent est ce pays ?', `
La France|L’Europe|L’Asie|L’Afrique
Le Japon|L’Asie|L’Europe|L’Océanie
L’Égypte|L’Afrique|L’Asie|L’Europe
Le Brésil|L’Amérique du Sud|L’Afrique|L’Europe
Le Canada|L’Amérique du Nord|L’Asie|L’Europe
L’Australie|L’Océanie|L’Asie|L’Afrique`),
    lesson('france', 'La France', '🇫🇷', 'Réponds juste', `
Plus haute montagne de France|Le Mont Blanc|Le Vercors|Le Puy de Dôme
Capitale de la France|Paris|Lyon|Marseille
Quelle mer borde le sud de la France ?|La Méditerranée|La Baltique|La mer Noire
Quelle couleur n’est pas dans le drapeau français ?|Vert|Bleu|Rouge
Quel fleuve passe à Paris ?|La Seine|La Loire|Le Rhône
Quel monument est à Paris ?|La tour Eiffel|Le Colisée|Big Ben`),
    lesson('monde', 'Les monuments du monde', '🗽', 'Dans quel pays se trouve ce monument ?', `
La tour Eiffel|En France|En Italie|Au Japon
Le Colisée|En Italie|En France|En Chine
Big Ben|Au Royaume-Uni|En France|En Italie
La statue de la Liberté|Aux États-Unis|Au Japon|En Italie
Les pyramides de Gizeh|En Égypte|En Chine|Au Mexique
La Grande Muraille|En Chine|En Égypte|En France`)]),

  mod('espace', 'L’espace', '🪐', 9, null, [
    lesson('planetes', 'Les planètes', '🪐', 'Réponds juste', `
La planète où nous vivons|La Terre|Mars|Vénus
La planète rouge|Mars|Vénus|Neptune
La plus grande planète|Jupiter|Mars|Mercure
La planète avec de grands anneaux|Saturne|Mars|Mercure
La plus proche du Soleil|Mercure|Neptune|Saturne
Combien y a-t-il de planètes dans le système solaire ?|8|5|12`),
    lesson('astres', 'Soleil et Lune', '🌙', 'Réponds juste', `
Le Soleil est…|Une étoile|Une planète|Un nuage
La Lune tourne autour de…|La Terre|Mars|Jupiter
La Terre tourne autour du…|Soleil|Lune|Vent
Que voit-on la nuit dans le ciel ?|Les étoiles|Un arc-en-ciel|Un nuage de sable
Un astronaute voyage dans…|L’espace|La mer|Le désert`),
    lesson('conquete', 'Voyager dans l’espace', '🚀', 'Réponds juste', `
Premier homme dans l’espace|Youri Gagarine|Neil Armstrong|Louis Pasteur
Premier homme sur la Lune|Neil Armstrong|Youri Gagarine|Thomas Pesquet
Astronaute français sur la station spatiale|Thomas Pesquet|Neil Armstrong|Napoléon
Le véhicule qui monte dans l’espace|La fusée|Le bateau|Le train
La station qui tourne autour de la Terre|La station spatiale|La tour Eiffel|Le phare`)]),

  mod('sciences', 'Sciences', '🔬', 10, null, [
    lesson('eau', 'L’eau', '💧', 'Réponds juste', `
L’eau gelée s’appelle…|La glace|La vapeur|Le nuage
L’eau qui chauffe beaucoup devient de la…|Vapeur|Glace|Neige
L’eau gèle à…|0 degré|100 degrés|50 degrés
L’eau bout à…|100 degrés|0 degré|50 degrés
La pluie tombe des…|Nuages|Arbres|Montagnes`),
    lesson('corpsscience', 'Dans le corps', '🫀', 'Quel organe ?', `
Il pompe le sang|Le cœur|Les poumons|L’estomac
On respire avec|Les poumons|Le cœur|Les reins
Il digère la nourriture|L’estomac|Le cœur|Les poumons
Il commande le corps|Le cerveau|Le cœur|L’estomac
Il protège le corps, c’est le…|Squelette|Cheveu|Ongle`),
    lesson('vivant', 'Les êtres vivants', '🌱', 'Réponds juste', `
Les plantes ont besoin de…|Lumière et d’eau|Bonbons|Télé
La chenille devient…|Un papillon|Une abeille|Une grenouille
Les baleines sont des…|Mammifères|Poissons|Oiseaux
Combien de pattes a un insecte ?|6|4|8
Combien de pattes a une araignée ?|8|6|4
L’œuf de la poule donne un…|Poussin|Chiot|Veau`),
    lesson('energie', 'Matière et énergie', '⚡', 'Réponds juste', `
Qu’est-ce qui nous attire vers le sol ?|La gravité|Le vent|Le bruit
Le Soleil nous donne…|De la lumière et de la chaleur|Du froid|De la pluie
L’aimant attire…|Le fer|Le bois|Le verre
Un objet qui ne laisse pas passer la lumière…|Est opaque|Est transparent|Est liquide
Une pile fabrique de…|L’électricité|L’eau|Le vent`)]),

  mod('espagnol', 'Espagnol', '🇪🇸', 10, { module: 'anglais', lessons: 1, label: 'Apprends d’abord une leçon d’Anglais' }, [
    lesson('es1', 'Les premiers mots', '👋', 'Comment dit-on en espagnol ?', `
Bonjour|Hola|Adiós|Gracias
Au revoir|Adiós|Hola|Gracias
Merci|Gracias|Hola|Adiós
S’il te plaît|Por favor|Gracias|Hola
Oui|Sí|No|Hola
Non|No|Sí|Gracias`),
    lesson('es2', 'Les nombres', '🔢', 'Comment dit-on en espagnol ?', `
Un|Uno|Dos|Tres
Deux|Dos|Uno|Tres
Trois|Tres|Dos|Uno
Quatre|Cuatro|Cinco|Tres
Cinq|Cinco|Cuatro|Seis
Dix|Diez|Cinco|Seis`),
    lesson('es3', 'Les mots du quotidien', '🏠', 'Comment dit-on en espagnol ?', `
La maison|La casa|El gato|El agua
Le chat|El gato|La casa|El agua
L’eau|El agua|La casa|El gato
Le chien|El perro|El gato|La casa
Le soleil|El sol|La luna|El agua
La lune|La luna|El sol|La casa`)]),

  mod('art', 'Arts', '🎨', 10, null, [
    lesson('peintres', 'Les artistes', '🖼️', 'Qui a fait cette œuvre ?', `
La Joconde|Léonard de Vinci|Picasso|Monet
Les Tournesols|Van Gogh|Léonard de Vinci|Picasso
Les Nymphéas|Monet|Picasso|Van Gogh
Guernica|Picasso|Monet|Van Gogh`),
    lesson('livres', 'Les livres', '📚', 'Qui a écrit ce livre ?', `
Le Petit Prince|Antoine de Saint-Exupéry|Victor Hugo|Jules Verne
Les Misérables|Victor Hugo|Jules Verne|Molière
Vingt mille lieues sous les mers|Jules Verne|Victor Hugo|Molière
Le Malade imaginaire|Molière|Victor Hugo|Jules Verne
Les Fables|La Fontaine|Victor Hugo|Jules Verne`),
    lesson('contes', 'Les contes', '🧚', 'De quel conte parle-t-on ?', `
Une fille perd sa chaussure de verre|Cendrillon|Le Petit Chaperon rouge|Blanche-Neige
Une fille en rouge va chez sa grand-mère|Le Petit Chaperon rouge|Cendrillon|Pinocchio
Un pantin dont le nez s’allonge quand il ment|Pinocchio|Cendrillon|Blanche-Neige
Une princesse et sept nains|Blanche-Neige|Cendrillon|Pinocchio
Trois petits animaux construisent des maisons|Les trois petits cochons|Pinocchio|Cendrillon`)]),

  mod('histoire', 'Histoire', '🏰', 12, V2, [
    lesson('dates', 'Les grandes dates', '📜', 'En quelle année ?', `
L’homme marche sur la Lune|1969|1869|1999
La Révolution française commence|1789|1492|1914
Christophe Colomb arrive en Amérique|1492|1789|1815
Début de l’an 2000|2000|1900|1999
Chute du mur de Berlin|1989|1914|1945`),
    lesson('personnages', 'Les personnages', '👑', 'Qui est-ce ?', `
Le Roi-Soleil|Louis XIV|Napoléon|Henri IV
Il est devenu empereur des Français|Napoléon|Louis XIV|Charlemagne
Elle a libéré Orléans|Jeanne d’Arc|Marie-Antoinette|Cléopâtre
Il a découvert le vaccin contre la rage|Louis Pasteur|Napoléon|Louis XIV
Il a construit la tour Eiffel|Gustave Eiffel|Napoléon|Louis Pasteur`),
    lesson('epoques', 'Les époques', '🗿', 'Quelle époque ?', `
L’époque des dinosaures|La Préhistoire|Le Moyen Âge|Les temps modernes
L’époque des châteaux forts et des chevaliers|Le Moyen Âge|La Préhistoire|L’Antiquité
L’époque des pharaons|L’Antiquité|Le Moyen Âge|La Préhistoire
La fête nationale en France est le…|14 juillet|1er janvier|25 décembre`)]),

  mod('allemand', 'Allemand', '🇩🇪', 12, { module: 'anglais', lessons: 2, label: 'Termine l’Anglais' }, [
    lesson('de1', 'Les premiers mots', '👋', 'Comment dit-on en allemand ?', `
Bonjour|Hallo|Tschüss|Danke
Au revoir|Tschüss|Hallo|Danke
Merci|Danke|Hallo|Tschüss
Oui|Ja|Nein|Danke
Non|Nein|Ja|Hallo`),
    lesson('de2', 'Les nombres', '🔢', 'Comment dit-on en allemand ?', `
Un|Eins|Zwei|Drei
Deux|Zwei|Eins|Drei
Trois|Drei|Zwei|Eins
Quatre|Vier|Fünf|Drei
Cinq|Fünf|Vier|Sechs`)])
];
