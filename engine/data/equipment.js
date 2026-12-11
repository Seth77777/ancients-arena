// ============================================================
// EQUIPMENT CATALOG
// ============================================================

export const EQUIPMENT = {

  // ─── TIER 1 ────────────────────────────────────────────────

  black_scythe:    { tier: 1, categories: [], name: 'Faux Noire',            icon: 'img/items/black_scythe.png',    combineCost: 500, recipe: [], isStarter: true,
                     stats: { ad: 12 },
                     passive: 'Gagnez 25 golds supplémentaires quand vous finissez votre tour au centre d\'une zone à golds.' },

  minor_mage_ring: { tier: 1, categories: [], name: 'Anneau du Mage Mineur', icon: 'img/items/minor_mage_ring.png', combineCost: 400, recipe: [], isStarter: true,
                     stats: { ap: 10, manaRegenPct: 35 },
                     passive: 'Chaque fois que vous infligez des dégâts magiques à un ennemi présent dans une zone de soin, gagnez 5 AP (max 10 cumuls, soit 50 AP). Vous perdez 1 cumul tous les 3 tours.' },

  soldier_dagger:  { tier: 1, categories: [], name: 'Dague du Soldat',       icon: 'img/items/soldier_dagger.png',  combineCost: 450, recipe: [], isStarter: true,
                     stats: { ad: 20, lifeSteal: 4 },
                     passive: 'Chaque attaque de base vous octroie un bouclier de 25 HP cumulable jusqu\'à votre prochain tour.' },

  magic_ring:      { tier: 1, categories: [], name: 'Anneau Magique',        icon: 'img/items/magic_ring.png',      combineCost: 450, recipe: [], isStarter: true,
                     stats: { ap: 30, maxHP: 70, hpRegen: 20 },
                     passive: 'Finir votre tour dans une zone de soin de votre équipe vous rend 10% de votre mana manquant.' },

  basic_shield:    { tier: 1, categories: [], name: 'Bouclier Basique',      icon: 'img/items/basic_shield.png',    combineCost: 400, recipe: [], isStarter: true,
                     stats: { maxHP: 100, hpRegen: 18 },
                     passive: 'Au début de votre tour, si vos HP sont inférieurs à 50% de votre max, récupérez 8% de vos HP manquants.' },

  // Patch 1.4.0 — starter Support évolutif
  faucille_spectrale: { tier: 1, categories: ['support'], name: 'Faucille Spectrale', icon: 'img/items/faucille_spectrale.png', combineCost: 500, recipe: [], isStarter: true,
                        stats: { goldPerTurn: 75, manaRegenPct: 50, hpRegenPct: 50 },
                        passive: 'Une fois par tour, toucher un ennemi avec un sort ou une attaque de base vous rapporte 75g. Après 600g gagnés avec ce passif, la Faucille Spectrale se transforme en Faucille Noire.',
                        roleRestriction: 'support',
                        roleRestrictionNote: 'Réservé aux Supports.' },

  faucille_noire:     { tier: 1, categories: ['support'], name: 'Faucille Noire', icon: 'img/items/faucille_noire.png', combineCost: 0, recipe: [], isStarter: true, notBuyable: true,
                        stats: { goldPerTurn: 75, manaRegenPct: 100, hpRegenPct: 100, ad: 40, ap: 40, maxHP: 250 },
                        passive: 'S\'obtient en complétant le passif de la Faucille Spectrale. Vous gagnez 25g par tour quand vous êtes hors d\'une zone à golds.',
                        roleRestriction: 'support',
                        roleRestrictionNote: 'Réservé aux Supports.' },

  petit_arc:       { tier: 1, categories: ['utilitaire'], name: 'Petit Arc',             icon: 'img/items/petit_arc.png',       combineCost: 800, recipe: [],
                     stats: { extraAutoAttacks: 1 } },

  mana_tear:       { tier: 1, categories: [], name: 'Larme de Mana',         icon: 'img/items/mana_tear.png',       combineCost: 400, recipe: [],
                     stats: { maxMana: 200, manaOnSpell: 25, manaOnSpellMax: 300, manaRegenPct: 25 },
                     passive: 'Chaque sort lancé augmente votre Mana max de 25 (max +300 via ce passif).' },

  simple_boots:    { tier: 1, categories: [], name: 'Bottes Simples',        icon: 'img/items/simple_boots.png',    combineCost: 300, recipe: [],
                     isBoots: true,
                     stats: { pm: 1 } },

  reinforced_boots: { tier: 2, categories: [], name: 'Bottes Renforcées',       icon: 'img/items/reinforced_boots.png', combineCost: 600, recipe: ['simple_boots', 'small_armor'],
                      isBoots: true,
                      stats: { pm: 2, armor: 12 },
                      passive: 'Réduit de 10% tous les dégâts reçus des attaques de base.' },

  anti_spell_boots: { tier: 2, categories: [], name: 'Bottes Anti-Sort',        icon: 'img/items/anti_spell_boots.png', combineCost: 550, recipe: ['simple_boots', 'small_antimagic_cape'],
                      isBoots: true,
                      stats: { pm: 2, mr: 12 },
                      passive: 'Les ralentissements que vous subissez sont réduits de 1 PM.' },

  sorcerer_boots:  { tier: 2, categories: [], name: 'Bottes du Sorcier',        icon: 'img/items/sorcerer_boots.png', combineCost: 800, recipe: ['simple_boots'],
                     isBoots: true,
                     stats: { pm: 2, ap: 25, manaRegenPct: 75 },
                     passive: 'Ignore 6% de la résistance magique adverse (peut devenir négative). Augmente votre régénération de mana de 75%.' },

  boots_of_celerity: { tier: 2, categories: [], name: 'Bottes de Célérité',      icon: 'img/items/boots_of_celerity.png', combineCost: 600, recipe: ['simple_boots'],
                       isBoots: true,
                       stats: { pm: 2, maxHP: 250, cdReduction: 1 } },

  speed_boots:     { tier: 2, categories: [], name: 'Bottes de Grande Vitesse', icon: 'img/items/speed_boots.png',  combineCost: 700, recipe: ['simple_boots'],
                     isBoots: true,
                     stats: { pm: 2 },
                     passive: 'Si vous n\'avez pas infligé de dégâts à un héros lors de votre dernier tour, recevez +1 PM ce tour.' },

  bottes_attaquant: { tier: 2, categories: [], name: 'Bottes de l\'Attaquant',  icon: 'img/items/bottes_attaquant.png', combineCost: 100, recipe: ['simple_boots', 'petit_arc'],
                      isBoots: true,
                      stats: { pm: 2, extraAutoAttacks: 1 },
                      passive: '+1 auto-attaque par tour.' },

  bottes_assassin:  { tier: 2, categories: ['assassin'], name: 'Bottes Assassines', icon: 'img/items/bottes_assassin.png', combineCost: 800, recipe: ['simple_boots'],
                      isBoots: true,
                      stats: { pm: 2 },
                      passive: 'Ignore 6% de l\'armure adverse (peut devenir négative).' },


  short_sword:     { tier: 1, categories: [], name: 'Petite Épée',           icon: 'img/items/short_sword.png',     combineCost: 400, recipe: [],
                     stats: { ad: 10 } },

  grande_pioche:   { tier: 1, categories: [], name: 'Grande Pioche',          icon: 'img/items/grande_pioche.png',   combineCost: 875, recipe: [],
                     stats: { ad: 25 } },

  dague_destructrice: { tier: 2, categories: [], name: 'Dague Destructrice',    icon: 'img/items/dague_destructrice.png', combineCost: 300, recipe: ['short_sword', 'short_sword'],
                        stats: { ad: 20 },
                        passive: 'Ignore 4% de l\'armure adverse (peut devenir négative).' },

  arc_percant:          { tier: 2, categories: [], name: 'Arc Perçant',           icon: 'img/items/arc_percant.png',          combineCost: 750, recipe: ['short_sword'],
                          stats: { ad: 25 },
                          passive: 'Ignore 20% de l\'armure de la cible lorsque vous lui infligez des dégâts physiques.' },

  arc_perforant_anges:  { tier: 3, categories: ['dpt'], name: 'Arc Perforant des Anges', icon: 'img/items/arc_perforant_anges.png', combineCost: 550,
                          recipe: ['arc_percant', 'teneur_d_arcs'],
                          stats: { ad: 35, critChance: 25 },
                          passive: 'Ignore 35% de l\'armure de la cible lorsque vous lui infligez des dégâts physiques. Inflige de 0 à 30% de dégâts bonus en fonction des HP max de la cible (0% à 1000 HP, 30% à 4000 HP).' },

  arc_des_morts:        { tier: 3, categories: ['dpt'], name: 'Arc des Morts',             icon: 'img/items/arc_des_morts.png',       combineCost: 150,
                          recipe: ['arc_percant', 'small_crit_cape', 'lame_ensanglanté'],
                          stats: { ad: 35, critChance: 25 },
                          passive: 'Vos dégâts physiques appliquent Hémorragie pendant 1 tour aux cibles touchées (soins −50%). Ignore 35% de l\'armure de la cible lorsque vous lui infligez des dégâts physiques.' },

  coeur_de_courage:     { tier: 2, categories: [], name: 'Cœur de Courage',        icon: 'img/items/coeur_de_courage.png',     combineCost: 350, recipe: ['mana_necklace'],
                          stats: { manaRegenPct: 50 } },

  couronne_princiere:   { tier: 3, categories: ['support', 'mage'], name: 'Couronne Princière',    icon: 'img/items/couronne_princiere.png',   combineCost: 400,
                          recipe: ['feu_follet', 'miroir_de_vie'],
                          stats: { ap: 50, cdReduction: 1, manaRegenPct: 125, pm: 1 },
                          passive: 'Vos alliés à 6 cases ou moins gagnent +1 PM au début de leur tour de jeu.' },

  enchanteur_rouge:     { tier: 3, categories: ['support', 'bruiser'], name: 'Enchanteur Rouge', icon: 'img/items/enchanteur_rouge.png',     combineCost: 700,
                          recipe: ['feu_follet', 'coeur_de_courage'],
                          stats: { ap: 45, manaRegenPct: 125, healEfficiency: 10 },
                          passive: 'Vos soins et boucliers sont 10% plus efficaces. Donner un bouclier à un allié lui donne +1 attaque de base par tour et 20 dégâts magiques par attaque de base pendant 2 tours (sans recharge, ne se cumule pas).' },

  protection_divine:    { tier: 3, categories: ['support'], name: 'Protection Divine',      icon: 'img/items/protection_divine.png',    combineCost: 900,
                          recipe: ['coeur_de_vie', 'coeur_de_courage'],
                          stats: { cdReduction: 1, maxHP: 250, manaRegenPct: 100, healEfficiency: 12 },
                          passive: 'Vos soins et boucliers sont 12% plus efficaces. Lorsqu\'un allié à moins de 10 cases subit un stun, ce stun est annulé et l\'allié est soigné de 250 HP (7 tours de CD).' },

  sanctuaire_de_lune:   { tier: 3, categories: ['support', 'mage'], name: 'Sanctuaire de Lune',       icon: 'img/items/sanctuaire_de_lune.png',    combineCost: 500,
                          recipe: ['coeur_de_vie', 'miroir_de_vie'],
                          stats: { ap: 25, cdReduction: 1, maxHP: 200, manaRegenPct: 125 },
                          passive: 'Quand vous soignez ou donnez un bouclier à un allié, l\'allié à 8 cases ou moins de lui à qui il manque le plus de HP (en %) reçoit 30% de ce soin ou 35% de ce bouclier. S\'il n\'y a aucun allié blessé à 8 cases ou moins, la cible reçoit elle-même ces 30% de soin ou 35% de bouclier en plus.' },

  bouclier_protecteur_divin: { tier: 3, categories: ['support', 'bruiser'], name: 'Bouclier Protecteur Divin', icon: 'img/items/bouclier_protecteur_divin.png', combineCost: 700,
                               recipe: ['coeur_de_vie', 'small_antimagic_cape', 'small_armor'],
                               stats: { maxHP: 300, cdReduction: 1, armor: 10, mr: 10 },
                               passive: 'Au début de chaque tour global, vos alliés à 6 cases ou moins gagnent un bouclier égal à 1,5% de vos HP max × le nombre de héros ennemis à 6 cases ou moins de vous. Se réactive à chaque tour global.' },

  coeur_du_monde:       { tier: 3, categories: ['support', 'mage'], name: 'Cœur du Monde',      icon: 'img/items/coeur_du_monde.png',       combineCost: 450,
                          recipe: ['baton_magique', 'coeur_de_courage', 'coeur_de_courage'],
                          stats: { ap: 45, manaRegenPct: 100, healEfficiency: 16 },
                          passive: 'Par tranche de 100% de régénération de mana bonus, gagnez +15 AP et +2% d\'efficacité des soins et boucliers.' },

  coeur_de_vie:         { tier: 2, categories: ['bruiser'], name: 'Cœur de Vie',           icon: 'img/items/coeur_de_vie.png',         combineCost: 400, recipe: ['life_crystal'],
                          stats: { maxHP: 200 } },

  ceinture_de_vie:      { tier: 2, categories: ['bruiser'], name: 'Ceinture de Vie',        icon: 'img/items/ceinture_de_vie.png',      combineCost: 450, recipe: ['life_crystal'],
                          stats: { maxHP: 280 } },

  armure_esprit_magique: { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Armure de l\'Esprit Magique', icon: 'img/items/armure_esprit_magique.png', combineCost: 650,
                           recipe: ['coeur_de_vie', 'cape_antimagie_moyenne'],
                           stats: { maxHP: 550, mr: 15, healEfficiency: 25 },
                           passive: 'Tous vos soins et régénérations sont améliorés de 25%.' },

  plaque_du_golem:      { tier: 3, categories: ['bruiser'], name: 'Plaque du Golem',         icon: 'img/items/plaque_du_golem.png',      combineCost: 850,
                          recipe: ['moyenne_armure', 'small_armor', 'life_crystal'],
                          stats: { maxHP: 400, armor: 20, pm: 1 },
                          passive: 'Vous pouvez esquiver 1 ralentissement par tour.' },


  coeur_de_titane:      { tier: 3, categories: ['bruiser'], name: 'Cœur de Titane',         icon: 'img/items/coeur_de_titane.png',      combineCost: 400,
                          recipe: ['ceinture_de_vie', 'ceinture_de_vie', 'life_crystal', 'life_crystal'],
                          stats: { maxHP: 900, hpRegenPct: 100 },
                          passive: 'Infliger une auto-attaque à un ennemi augmente définitivement vos HP max de 3% et lui inflige 2% de vos HP max en dégâts physiques (max 1 fois par tour par adversaire).' },

  armure_de_la_vie:     { tier: 3, categories: ['bruiser'], name: 'Armure de la Vie',       icon: 'img/items/armure_de_la_vie.png',     combineCost: 400,
                          recipe: ['ceinture_de_vie', 'ceinture_de_vie', 'life_crystal', 'life_crystal'],
                          stats: { maxHP: 1000, hpRegenPct: 200 },
                          passive: 'Si vous n\'avez pas reçu de dégâts lors de votre dernier tour de jeu, vous régénérez 10% de vos HP manquants. Vous gagnez des HP max supplémentaires égaux à 12% des HP max donnés par vos objets (celui-ci compris).' },

  plastron_brulant:     { tier: 2, categories: ['bruiser'], name: 'Plastron Brûlant',      icon: 'img/items/plastron_brulant.png',     combineCost: 500, recipe: ['small_armor'],
                          stats: { armor: 15, maxHP: 70 },
                          passive: 'Subir des dégâts physiques applique Hémorragie sur l\'attaquant pendant 1 tour (soins −50%).' },

  boule_de_piques:      { tier: 2, categories: ['bruiser'], name: 'Boule de Piques',        icon: 'img/items/boule_de_piques.png',      combineCost: 150, recipe: ['small_armor', 'small_armor', 'short_sword'],
                          stats: { ad: 15, armor: 12 } },

  plastron_du_diable_immortel: { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Plastron du Diable Immortel', icon: 'img/items/plastron_du_diable_immortel.png', combineCost: 800,
                                  recipe: ['moyenne_armure', 'coeur_de_vie', 'life_crystal'],
                                  stats: { maxHP: 400, cdReduction: 1, armor: 15 },
                                  passive: '2 tours après avoir subi des dégâts, inflige 3% de vos HP max aux ennemis à ≤5 cases en dégâts magiques et vous soigne de 250% des dégâts totaux infligés (après résistances).' },

  couronne_du_gladiateur: { tier: 3, categories: ['bruiser', 'support'], name: 'Couronne du Gladiateur', icon: 'img/items/couronne_du_gladiateur.png', combineCost: 400,
                            recipe: ['coeur_de_vie', 'moyenne_armure', 'regen_necklace'],
                            stats: { maxHP: 200, hpRegenPct: 100, armor: 15 },
                            passive: 'Protège l\'allié le plus proche de vous (6 cases ou moins) : 14% des dégâts qu\'il subit (avant résistances) vous sont redirigés, puis réduits par vos résistances. Vous êtes soigné de 12% des dégâts que cet allié inflige (après résistances).' },

  armure_de_stalnoth:   { tier: 3, categories: ['bruiser'], name: 'Armure de Stal\'noth',   icon: 'img/items/armure_de_stalnoth.png',   combineCost: 450,
                          recipe: ['plastron_brulant', 'moyenne_armure', 'life_crystal'],
                          stats: { maxHP: 150, armor: 20 },
                          passive: 'Subir des dégâts physiques renvoie 20 + 2×Armure dégâts magiques à l\'attaquant et lui applique Hémorragie.' },

  pistolet_magique:     { tier: 3, notInUtil: true, categories: ['dpt', 'mage'], name: 'Pistolet Magique',    icon: 'img/items/pistolet_magique.png',  combineCost: 600,
                          recipe: ['sceptre_de_vie', 'alternateur_de_puissance', 'petit_grimoire'],
                          stats: { ad: 40, ap: 80, lifeSteal: 10 },
                          passive: 'Vos sorts ayant à la fois un ratio AD et un ratio AP infligent 20% de dégâts supplémentaires.' },

  lame_antimagie:       { tier: 2, categories: [], name: 'Lame Antimagie',         icon: 'img/items/lame_antimagie.png',       combineCost: 350, recipe: ['short_sword', 'small_antimagic_cape'],
                          stats: { ad: 30, mr: 10 } },

  combattant_antimage:  { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser', 'assassin'], name: 'Combattant Anti-Mage',  icon: 'img/items/combattant_antimage.png',  combineCost: 750,
                          recipe: ['lame_antimagie', 'marteau_sinad'],
                          stats: { ad: 60, cdReduction: 1, mr: 18 },
                          passive: 'Si des dégâts magiques devaient vous laisser sous 30% de vos HP max, vous gagnez un bouclier qui absorbe 200 + 150% (120% à distance) de votre AD bonus en dégâts magiques pendant 2 tours, et +15% de vol de vie pendant cette même durée.' },

  sceptre_de_vie:  { tier: 2, categories: [], name: 'Sceptre de Vie',          icon: 'img/items/sceptre_de_vie.png',   combineCost: 500, recipe: ['short_sword'],
                     stats: { ad: 20, lifeSteal: 10 } },

  lame_du_diable:  { tier: 3, notInUtil: true, categories: ['dpt'], name: 'Lame du Diable',     icon: 'img/items/lame_du_diable.png',  combineCost: 725,
                     recipe: ['petit_arc', 'sceptre_de_vie', 'grande_pioche'],
                     stats: { ad: 40, extraAutoAttacks: 1, lifeSteal: 10 },
                     passive: 'Vos auto-attaques infligent des dégâts magiques bonus égaux à 0,5% des HP max de la cible par tour de jeu écoulé, jusqu\'à 7% au corps à corps (PO 1, atteint au tour 14) ou 5% à distance (tour 10).' },

  grosse_lame:     { tier: 2, categories: [], name: 'Grosse Lame',           icon: 'img/items/grosse_lame.png',     combineCost: 900, recipe: ['short_sword'],
                     stats: { ad: 45 } },

  revolver_d_or:   { tier: 3, categories: ['dpt', 'assassin'], name: 'Révolver d\'Or',       icon: 'img/items/revolver_d_or.png',   combineCost: 525,
                     recipe: ['grande_pioche', 'dague_destructrice', 'small_crit_cape'],
                     stats: { ad: 50, critChance: 25 },
                     passive: 'Ignore 4,5% de l\'armure adverse (peut devenir négative). Collecte — Vous gagnez des golds équivalents à 35% des dégâts infligés. Exécution — Si une attaque ou un sort laisse un ennemi à 5% de ses HP max ou moins, il meurt.' },

  lame_d_infini:   { tier: 3, categories: ['dpt'], name: "Lame d'Infini",        icon: 'img/items/lame_d_infini.png',   combineCost: 725,
                     recipe: ['grande_pioche', 'grosse_lame', 'small_crit_cape'],
                     stats: { ad: 75, critChance: 25 },
                     passive: 'Vos auto-attaques et sorts physiques critiques infligent 1,3 fois les dégâts d\'un critique normal (390% au lieu de 300%).' },

lame_electrique: { tier: 3, categories: ['dpt'], name: 'Lame Électrique',       icon: 'img/items/lame_electrique.png', combineCost: 425,
                     recipe: ['petit_arc', 'grande_pioche', 'feu_follet'],
                     stats: { ap: 45, ad: 45, extraAutoAttacks: 1 },
                     passive: 'Chaque auto-attaque donne 25% d\'énergie. À 100%, l\'énergie est consommée et l\'attaque inflige 80 dégâts magiques à tous les ennemis à moins de 6 cases Manhattan de la cible.' },


  anneau_divin:          { tier: 3, notInUtil: true, categories: ['dpt', 'assassin'], name: 'Anneau Divin',              icon: 'img/items/anneau_divin.png',         combineCost: 550,
                           recipe: ['dague_destructrice', 'marteau_sinad'],
                           stats: { ad: 55, cdReduction: 1 },
                           passive: 'Ignore 6% de l\'armure adverse (peut devenir négative). Ultime Chasseur — Vos dégâts physiques d\'ultime sont augmentés de 15%.' },

  lame_du_ninja:         { tier: 3, categories: ['dpt', 'assassin'], name: 'Lame du Ninja',              icon: 'img/items/lame_du_ninja.png',        combineCost: 675,
                           recipe: ['short_sword', 'short_sword', 'short_sword', 'dague_destructrice'],
                           stats: { ad: 55 },
                           passive: 'Ignore 7% de l\'armure adverse (peut devenir négative). Si vous n\'avez pas infligé de dégâts à un héros ennemi lors de votre précédent tour (décompte à partir de l\'achat), vous gagnez 1 PM pour ce tour.' },

  lame_tueuse_boucliers: { tier: 3, categories: ['dpt'], name: 'Lame Tueuse de Boucliers', icon: 'img/items/lame_tueuse_boucliers.png', combineCost: 650,
                           recipe: ['dague_destructrice', 'grande_pioche'],
                           stats: { ad: 55 },
                           passive: 'Ignore 6% de l\'armure adverse (peut devenir négative). Lorsque vous attaquez une cible qui a un bouclier, les dégâts infligés sont doublés contre le bouclier (normaux contre les HP). Les boucliers que la cible obtient pendant les 3 tours suivants sont réduits de 50%.' },

  canon_de_feu:    { tier: 3, categories: ['dpt'], name: 'Canon de Feu',          icon: 'img/items/canon_de_feu.png',    combineCost: 650,
                     recipe: ['epees_croisees', 'petit_arc'],
                     stats: { critChance: 25, extraAutoAttacks: 1 },
                     passive: 'Chaque auto-attaque donne 25% d\'énergie. À 100%, l\'énergie est consommée : votre prochaine attaque de base gagne 2 PO et inflige 40 dégâts magiques à la cible.' },

  arc_multiple:    { tier: 3, categories: ['dpt'], name: 'Arc Multiple',          icon: 'img/items/arc_multiple.png',    combineCost: 650,
                     recipe: ['epees_croisees', 'petit_arc'],
                     stats: { extraAutoAttacks: 1, critChance: 25 },
                     passive: 'Vos attaques de base (pas les sorts) touchent aussi les héros ennemis à moins de 5 cases de la cible, avec 60% des dégâts et 60% des effets à l\'impact.' },

  epee_double_feu: { tier: 3, categories: ['dpt'], name: 'Épée Double de Feu',   icon: 'img/items/epee_double_feu.png', combineCost: 1000,
                     recipe: ['life_crystal', 'grande_pioche', 'petit_grimoire'],
                     stats: { ad: 30, ap: 30, maxHP: 250 },
                     passive: 'Les auto-attaques appliquent 2 fois les effets à l\'impact (Lame du Diable, Poignard de Dieu, etc.).' },

  // ─── TIER 2 — Générique (suite) ─────────────────────────────

  lame_ensanglanté: { tier: 2, categories: [], name: 'Lame Ensanglantée',       icon: 'img/items/lame_ensanglantee.png', combineCost: 450,
                      recipe: ['short_sword'],
                      stats: { ad: 18 },
                      passive: 'Vos dégâts physiques appliquent Hémorragie pendant 1 tour aux cibles touchées (soins −50%).' },

  epee_ensanglantee: { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser', 'assassin'], name: 'Épée Ensanglantée', icon: 'img/items/epee_ensanglantee.png', combineCost: 325,
                       recipe: ['grande_pioche', 'grosse_lame', 'sceptre_de_vie'],
                       stats: { ad: 80, lifeSteal: 15 },
                       passive: 'Le vol de vie qui dépasse vos HP max est converti en bouclier (max 345), qui ne disparaît pas avec le temps.' },


couperet_du_demon: { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser'], name: 'Couperet du Démon', icon: 'img/items/couperet_du_demon.png', combineCost: 225,
                       recipe: ['white_walker_hammer', 'coeur_de_vie', 'grande_pioche'],
                       stats: { ad: 45, cdReduction: 1, maxHP: 400 },
                       passive: 'Fuite — Votre première attaque de base du tour sur un ennemi vous octroie 1 PM supplémentaire. Brise Armure — Chaque attaque de base ou sort à dégâts physiques réduit l\'armure de la cible de 6% de son armure totale (max 30%) pendant 5 tours.' },


  fleau_du_chevalier_bleu: { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser'], name: 'Fléau du Chevalier Bleu', icon: 'img/items/fleau_du_chevalier_bleu.png', combineCost: 500,
                              recipe: ['white_walker_hammer', 'black_blade'],
                              stats: { ad: 40, maxHP: 450 },
                              passive: 'Bénédiction du Chevalier Bleu — CD de votre Sort 3 −2. Lors du lancer de votre ultime, gagnez +1 PM et +2 attaques ce tour.' },

  marteau_sinad:   { tier: 2, categories: [], name: 'Marteau de Sinad',       icon: 'img/items/marteau_sinad.png',   combineCost: 250,
                     recipe: ['short_sword', 'short_sword'],
                     stats: { ad: 35, cdReduction: 1 },
                     passive: 'Réduit de 1 le CD de tous vos sorts lors de leur utilisation (minimum 1 ; minimum 2 pour les sorts infligeant un stun).' },

  life_crystal:    { tier: 1, categories: [], name: 'Cristal de Vie',        icon: 'img/items/life_crystal.png',    combineCost: 400, recipe: [],
                     stats: { maxHP: 100 } },

  mana_crystal:    { tier: 1, categories: [], name: 'Cristal de Mana',       icon: 'img/items/mana_crystal.png',    combineCost: 300, recipe: [],
                     stats: { maxMana: 80 } },

  regen_necklace:  { tier: 1, categories: [], name: 'Collier Régénérant',    icon: 'img/items/regen_necklace.png',  combineCost: 300, recipe: [],
                     stats: { hpRegen: 10 } },

  mana_necklace:   { tier: 1, categories: [], name: 'Collier de Mana',       icon: 'img/items/mana_necklace.png',   combineCost: 240, recipe: [],
                     stats: { manaRegenPct: 25 } },



  small_crit_cape:      { tier: 1, categories: [], name: 'Petite Cape Critique',   icon: 'img/items/small_crit_cape.png',   combineCost: 400, recipe: [],
                          stats: { critChance: 8 },
                          passive: 'Les attaques de base ont une chance de coup critique.' },

  teneur_d_arcs:        { tier: 2, categories: ['dpt'], name: 'Teneur d\'Arcs',          icon: 'img/items/teneur_d_arcs.png',     combineCost: 350,
                          recipe: ['short_sword', 'small_crit_cape'],
                          stats: { critChance: 20, ad: 15 } },

  danse_des_morts:      { tier: 3, categories: ['dpt'], name: 'Danse des Morts',    icon: 'img/items/danse_des_morts.png',   combineCost: 650,
                          recipe: ['epees_croisees', 'petit_arc'],
                          stats: { critChance: 25, extraAutoAttacks: 1, pm: 1 },
                          passive: 'Vous pouvez traverser les murs et les adversaires (impossible de finir sur une case occupée).' },

  lames_navitiennes:    { tier: 3, categories: ['dpt'], name: 'Lames Navitiennes',  icon: 'img/items/lames_navitiennes.png', combineCost: 950,
                          recipe: ['epees_croisees', 'petit_arc'],
                          stats: { critChance: 25, extraAutoAttacks: 1 },
                          passive: 'Chaque auto-attaque réduit le CD de tous vos sorts de 1 (2 fois par tour au maximum).' },

  epees_croisees:       { tier: 2, categories: [], name: 'Épées Croisées',          icon: 'img/items/epees_croisees.png',    combineCost: 700, recipe: ['small_crit_cape'],
                          stats: { critChance: 15 },
                          passive: 'Jambes de Feu — Au début de votre tour, gagnez 1 PM ce tour (3 tours de CD).' },

  small_antimagic_cape: { tier: 1, categories: [], name: 'Petite Cape Antimagie',  icon: 'img/items/small_antimagic_cape.png', combineCost: 400, recipe: [],
                          stats: { mr: 7 } },

  cape_antimagie_moyenne: { tier: 2, categories: [], name: 'Cape Moyenne d\'Antimagie', icon: 'img/items/cape_antimagie_moyenne.png', combineCost: 350,
                            recipe: ['life_crystal', 'small_antimagic_cape'],
                            stats: { maxHP: 180, mr: 12 } },

  small_armor:          { tier: 1, categories: [], name: 'Petite Armure',           icon: 'img/items/small_armor.png',       combineCost: 400, recipe: [],
                          stats: { armor: 7 } },

  moyenne_armure:       { tier: 2, categories: [], name: 'Moyenne Armure',           icon: 'img/items/moyenne_armure.png',    combineCost: 300, recipe: ['small_armor'],
                          stats: { armor: 12 } },

  le_voyageur:          { tier: 2, categories: ['bruiser', 'support'], name: 'Le Voyageur', icon: 'img/items/le_voyageur.png', combineCost: 300, recipe: ['life_crystal', 'moyenne_armure'],
                          stats: { maxHP: 250, armor: 14, pm: 1, goldPerTurn: 30 },
                          passive: 'Vous gagnez 30 golds supplémentaires par tour. Vos alliés présents à 6 cases ou moins gagnent 30 golds supplémentaires par tour.' },

  flamme_intense:       { tier: 2, categories: ['bruiser'], name: 'Flamme Intense',  icon: 'img/items/flamme_intense.png',    combineCost: 350, recipe: ['life_crystal'],
                          stats: { maxHP: 200 },
                          passive: 'Les ennemis présents sur une case adjacente à la fin de votre tour subissent 1% de vos HP max en dégâts magiques.' },

  flamme_du_soleil_flamboyant: { tier: 3, categories: ['bruiser'], name: 'Flamme du Soleil Flamboyant', icon: 'img/items/flamme_du_soleil_flamboyant.png', combineCost: 350,
                                 recipe: ['flamme_intense', 'moyenne_armure', 'life_crystal'],
                                 stats: { maxHP: 350, armor: 15 },
                                 passive: 'Les ennemis à 3 cases ou moins à la fin de votre tour subissent 20 + 2% de vos HP max en dégâts magiques.' },

  petit_grimoire:  { tier: 1, categories: [], name: 'Petit Grimoire',          icon: 'img/items/petit_grimoire.png',   combineCost: 400, recipe: [],
                     stats: { ap: 15 } },

  barriere_de_jade:    { tier: 2, categories: ['mage', 'support'], name: 'Barrière de Jade', icon: 'img/items/barriere_de_jade.png', combineCost: 0,
                         recipe: ['petit_grimoire', 'petit_grimoire', 'small_antimagic_cape'],
                         stats: { ap: 45, mr: 10 } },

  voile_antimagie:     { tier: 3, categories: ['mage', 'support'], name: 'Voile Antimagie',   icon: 'img/items/voile_antimagie.png',   combineCost: 200,
                         recipe: ['barriere_de_jade', 'gros_baton_magique'],
                         stats: { ap: 105, mr: 15 },
                         passive: 'Le Voile — 1 fois tous les 3 tours, vous bloquez les dégâts d\'un sort à dégâts magiques que vous subissez.' },


  // ─── TIER 2 — Mage ──────────────────────────────────────────

  alternateur_de_puissance: { tier: 2, categories: ['mage'], name: 'Alternateur de Puissance', icon: 'img/items/alternateur_de_puissance.png', combineCost: 300,
                              recipe: ['petit_grimoire', 'petit_grimoire'],
                              stats: { ap: 45 },
                              passive: 'Infliger des dégâts magiques à un héros ennemi lui inflige 65 dégâts magiques bonus (CD 4 tours).' },

  grimoire_magique: { tier: 2, categories: [], name: 'Grimoire Magique',         icon: 'img/items/grimoire_magique.png',  combineCost: 500, recipe: ['petit_grimoire'],
                      stats: { ap: 25, maxMana: 100 },
                      passive: 'Récupérez 50 points de mana s\'il vous reste au moins 1 PM à la fin de votre tour.' },

  furie_magique:      { tier: 3, categories: ['mage'], name: 'Furie Magique',           icon: 'img/items/furie_magique.png',      combineCost: 900,
                        recipe: ['alternateur_de_puissance', 'gros_baton_magique'],
                        stats: { ap: 130 },
                        passive: 'Ignore 10% de la résistance magique adverse (peut devenir négative). Flammes de Furie — Vos dégâts magiques contre des cibles ayant moins de 40% de leurs HP max infligent 20% de dégâts en plus.' },

  gros_baton_magique: { tier: 2, categories: ['mage'], name: 'Gros Bâton Magique',    icon: 'img/items/gros_baton_magique.png', combineCost: 300,
                        recipe: ['baton_magique', 'petit_grimoire'],
                        stats: { ap: 80 } },

  chapeau_de_dieu:    { tier: 3, categories: ['mage'], name: 'Chapeau de Dieu',       icon: 'img/items/chapeau_de_dieu.png',    combineCost: 1100,
                        recipe: ['gros_baton_magique', 'baton_magique'],
                        stats: { ap: 120 },
                        passive: 'Votre AP totale est multipliée par 1,4 (calculé après ajout des stats de cet item).' },

  cristal_de_vide: { tier: 2, categories: ['mage'], name: 'Cristal de Vide',          icon: 'img/items/cristal_de_vide.png',  combineCost: 700,
                     recipe: ['petit_grimoire'],
                     stats: { ap: 25 },
                     passive: 'Vos dégâts magiques ignorent 15% de la résistance magique adverse (ne peut pas devenir négative).' },

  baton_des_abysses: { tier: 3, categories: ['mage'], name: 'Bâton des Abysses',      icon: 'img/items/baton_des_abysses.png', combineCost: 1050,
                       recipe: ['cristal_de_vide', 'baton_magique'],
                       stats: { ap: 90 },
                       passive: 'Vos dégâts magiques ignorent 40% de l\'armure adverse (ne peut pas devenir négative via cet item).' },

  baton_magique:   { tier: 2, categories: ['mage'], name: 'Bâton Magique',            icon: 'img/items/baton_magique.png',    combineCost: 400,
                     recipe: ['petit_grimoire'],
                     stats: { ap: 35 } },

  boule_du_demon:  { tier: 2, categories: ['mage'], name: 'Boule du Démon',              icon: 'img/items/boule_du_demon.png',   combineCost: 400,
                     recipe: ['petit_grimoire'],
                     stats: { ap: 25 },
                     passive: 'Vos dégâts magiques appliquent Hémorragie à la cible pendant 1 tour (soins −50%).' },

  feu_follet:      { tier: 2, categories: [], name: 'Feu Follet',                       icon: 'img/items/feu_follet.png',       combineCost: 500,
                     recipe: ['petit_grimoire'],
                     stats: { ap: 30, pm: 1 } },

  livre_incantations: { tier: 2, categories: [], name: "Livre d'Incantations",          icon: 'img/items/livre_incantations.png', combineCost: 400,
                        recipe: ['petit_grimoire'],
                        stats: { ap: 30, cdReduction: 1 } },

  focus_lointain:     { tier: 3, notInUtil: true, categories: ['mage'], name: 'Focus Lointain',             icon: 'img/items/focus_lointain.png',     combineCost: 600,
                        recipe: ['livre_incantations', 'livre_incantations', 'petit_grimoire'],
                        stats: { ap: 75, cdReduction: 2 },
                        passive: 'Toucher un ennemi à plus de 5 cases avec un sort magique pose une marque. Le prochain sort magique sur cette cible ce tour inflige 15% de dégâts supplémentaires.' },

  catalyseur_noir:    { tier: 2, categories: ['mage', 'bruiser'], name: 'Catalyseur Noir', icon: 'img/items/catalyseur_noir.png',    combineCost: 150,
                        recipe: ['life_crystal', 'life_crystal', 'mana_crystal'],
                        stats: { maxHP: 300, maxMana: 350 },
                        passive: '20% des dégâts reçus (pré-résistances) sont convertis en mana.' },

  miroir_de_vie:      { tier: 2, categories: ['mage'], name: 'Miroir de Vie',             icon: 'img/items/miroir_de_vie.png',      combineCost: 250,
                        recipe: ['mana_necklace', 'petit_grimoire'],
                        stats: { ap: 25, manaRegenPct: 50 } },

  echo_du_coeur:      { tier: 3, categories: ['mage', 'support'], name: 'Écho du Cœur',         icon: 'img/items/echo_du_coeur.png',      combineCost: 500,
                        recipe: ['coeur_de_vie', 'life_crystal'],
                        stats: { ap: 35, cdReduction: 1, maxHP: 200, manaRegenPct: 125 },
                        passive: 'Gagnez 35% des dégâts infligés aux champions ennemis (avant résistances) en charges (max 250). Consommez ces charges lors de vos soins ou boucliers pour les amplifier.' },

  blason_glorieux:    { tier: 3, categories: ['mage'], name: 'Blason Glorieux',           icon: 'img/items/blason_glorieux.png',    combineCost: 700,
                        recipe: ['miroir_de_vie', 'petit_grimoire', 'petit_grimoire'],
                        stats: { ap: 60, manaRegenPct: 150, cdReduction: 1 },
                        passive: 'Vos sorts qui immobilisent (root) ou étourdissent ont 1 tour de recharge en moins (en plus de la réduction de recharge de l\'objet). Infliger un débuff à un ennemi (ralentissement, mutisme, root, hémorragie, étourdissement…) augmente de 7% les dégâts qu\'il subit pendant 2 tours.' },

  poignard_de_dieu:   { tier: 3, notInUtil: true, categories: ['mage', 'bruiser'], name: 'Poignard de Dieu',    icon: 'img/items/poignard_de_dieu.png',   combineCost: 500,
                        recipe: ['livre_incantations', 'baton_magique', 'petit_arc'],
                        stats: { ap: 80, cdReduction: 1, extraAutoAttacks: 1 },
                        passive: 'Vos attaques de base infligent 15 + 0,15×AP dégâts magiques supplémentaires (n\'active pas les passifs d\'items liés aux attaques de base).' },

  masque_hante:       { tier: 2, categories: ['mage', 'bruiser'], name: 'Masque Hanté',        icon: 'img/items/masque_hante.png',       combineCost: 300,
                        recipe: ['petit_grimoire', 'life_crystal'],
                        stats: { ap: 30, maxHP: 200 } },

  ceinture_propulsee: { tier: 3, notInUtil: true, categories: ['mage', 'bruiser'], name: 'Ceinture Propulsée', icon: 'img/items/ceinture_propulsee.png', combineCost: 350,
                        recipe: ['alternateur_de_puissance', 'coeur_de_vie', 'life_crystal'],
                        stats: { ap: 60, cdReduction: 1, maxHP: 350 },
                        passive: 'Propulsion — Après un dash, toutes vos sources de dégâts (sorts et attaques de base) infligent 0,1×AP dégâts magiques supplémentaires jusqu\'à la fin du tour.' },

  oeil_demoniaque:    { tier: 3, notInUtil: true, categories: ['mage', 'bruiser'], name: 'Oeil Démoniaque',      icon: 'img/items/oeil_demoniaque.png',    combineCost: 950,
                        recipe: ['masque_hante', 'livre_incantations'],
                        stats: { ap: 70, cdReduction: 1, maxHP: 350, lifeSteal: 10 },
                        passive: 'Chaque source de dégâts magiques inflige des dégâts bruts supplémentaires équivalents à 7% des dégâts magiques infligés. Vous gagnez de l\'AP égale à 2% de vos HP max.' },

  masque_de_larme:    { tier: 3, categories: ['mage', 'bruiser'], name: 'Masque de Larme',     icon: 'img/items/masque_de_larme.png',    combineCost: 700,
                        recipe: ['masque_hante', 'baton_magique'],
                        stats: { ap: 75, maxHP: 300 },
                        passive: 'Toucher un ennemi avec un sort lui inflige 2% de ses HP max en dégâts bruts par tour pendant 3 tours. De plus, gagnez +2% de dégâts par tour passé en combat (max +10%) ; ce bonus disparaît après 2 tours sans infliger ni subir de dégâts.' },

  baton_anciennete:   { tier: 3, categories: ['mage', 'bruiser'], name: "Bâton d'Ancienneté", icon: 'img/items/baton_anciennete.png',  combineCost: 450,
                        recipe: ['catalyseur_noir', 'baton_magique'],
                        stats: { ap: 45, maxHP: 350, maxMana: 500 },
                        passive: 'Développement ancien — Gagnez +3 AP, +10 HP max et +30 Mana max par tour (max 10 fois). 30% des dégâts reçus (pré-résistances) sont convertis en mana.' },

  sceptre_de_glace:   { tier: 3, categories: ['mage'], name: 'Sceptre de Glace',         icon: 'img/items/sceptre_de_glace.png',   combineCost: 450,
                        recipe: ['baton_magique', 'ceinture_de_vie', 'petit_grimoire'],
                        stats: { ap: 65, maxHP: 400 },
                        passive: 'Vos dégâts magiques (hors objets) ralentissent les cibles de 1 PM pendant 1 tour (max 2 stacks par cible via cet item).' },

  sceptre_du_malin:   { tier: 3, notInUtil: true, categories: ['mage'], name: 'Sceptre du Malin',           icon: 'img/items/sceptre_du_malin.png',   combineCost: 450,
                        recipe: ['grimoire_magique', 'baton_magique'],
                        stats: { ap: 90, cdReduction: 1, maxMana: 400 },
                        passive: 'Réduit de 2 le CD de votre ultime lors de son utilisation (minimum 1). Si votre ultime inflige des dégâts magiques, les ennemis touchés reçoivent 20 + 0,15×AP dégâts magiques supplémentaires.' },

  torche_sombre:      { tier: 3, notInUtil: true, categories: ['mage'], name: 'Torche Sombre',              icon: 'img/items/torche_sombre.png',      combineCost: 700,
                        recipe: ['grimoire_magique', 'grimoire_magique'],
                        stats: { ap: 80, cdReduction: 1, maxMana: 600 },
                        passive: 'Toucher un ennemi avec un sort lui inflige 20 + 0,15×AP dégâts magiques par tour pendant 3 tours. Chaque ennemi touché par ce passif vous donne +4% d\'AP tant que sa brûlure dure.' },

  casque_necrometien: { tier: 3, notInUtil: true, categories: [], name: 'Casque du Nécromentien',        icon: 'img/items/casque_necrometien.png', combineCost: 450,
                        recipe: ['feu_follet', 'livre_incantations', 'coeur_de_vie'],
                        stats: { ap: 75, cdReduction: 2, pm: 1, maxHP: 350 },
                        passive: 'Toucher Magique — Toucher une cible avec un sort infligeant des dégâts magiques vous donne +1 PM pour ce tour (une fois par sort).' },

  // ─── TIER 2 — Générique ─────────────────────────────────────

  black_blade:         { tier: 2, categories: [], name: 'Lame Noire',                 icon: 'img/items/black_blade.png',         combineCost: 400,
                         recipe: ['short_sword', 'life_crystal'],
                         stats: { ad: 30, maxHP: 140 } },

  hydre_de_poseidon:   { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser'], name: 'Hydre de Poséidon', icon: 'img/items/hydre_de_poseidon.png', combineCost: 50,
                         recipe: ['ceinture_de_vie', 'hache_de_guerre', 'black_blade'],
                         stats: { ad: 40, maxHP: 600 },
                         passive: 'Soif de vie — Vos attaques de base infligent 2% de vos HP max en dégâts physiques supplémentaires à la cible, et 3% de vos HP max aux autres ennemis à 4 cases ou moins de la cible.' },

  // ─── TIER 2 — Bruiser / Tank ────────────────────────────────

  white_walker_hammer: { tier: 2, categories: ['bruiser'], name: 'Marteau du Marcheur Blanc', icon: 'img/items/white_walker_hammer.png', combineCost: 350,
                         recipe: ['life_crystal', 'short_sword'],
                         stats: { maxHP: 120, ad: 15 },
                         passive: 'Chaque attaque de base infligée à un ennemi vous octroie 1 PM supplémentaire ce tour.' },

  blue_blade:          { tier: 2, categories: ['bruiser'], name: 'Lame Bleue',                icon: 'img/items/blue_blade.png',          combineCost: 900,
                         recipe: ['mana_crystal'],
                         stats: { maxMana: 80, cdReduction: 1 },
                         passive: 'UNIQUE — Lame Enchantée (ne se cumule pas avec les autres objets Lame Enchantée) : vos attaques de base renforcées par un sort infligent 1,2×AD de base dégâts physiques supplémentaires (1 fois par tour).' },

  bouclier_gele:       { tier: 2, categories: [], name: 'Bouclier Gelé',               icon: 'img/items/bouclier_gele.png',       combineCost: 300,
                         recipe: ['small_armor', 'mana_crystal'],
                         stats: { maxMana: 130, manaRegen: 10, armor: 13 } },

  gantelet_refroidissant: { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Gantelet Refroidissant', icon: 'img/items/gantelet_refroidissant.png', combineCost: 800,
                            recipe: ['blue_blade', 'life_crystal', 'moyenne_armure'],
                            stats: { maxMana: 250, cdReduction: 1, armor: 15, maxHP: 300 },
                            passive: 'UNIQUE — Lame Enchantée (ne se cumule pas avec les autres objets Lame Enchantée) : Gelure — vos attaques de base renforcées ralentissent la cible (−2 PM au prochain tour). La zone autour de la cible augmente avec votre armure totale (≥20% : 1-3-1 ; ≥30% : 1-3-5-3-1, cappé à 40%). De plus, inflige 3×Armure% + 2×AD de base dégâts magiques supplémentaires (ex : 35% armure, 60 AD de base → 225 dégâts). 1 fois par tour.' },

  diamant_de_glace:    { tier: 3, categories: ['bruiser', 'support'], name: 'Diamant de Glace', icon: 'img/items/diamant_de_glace.png', combineCost: 600,
                         recipe: ['plastron_du_gardien', 'bouclier_gele'],
                         stats: { cdReduction: 1, maxMana: 400, armor: 20 },
                         passive: 'Les ennemis à 7 cases ou moins ont 1 attaque de base de moins par tour (minimum 1).' },

  couronne_de_la_reine: { tier: 3, categories: ['support', 'mage'], name: 'Couronne de la Reine', icon: 'img/items/couronne_de_la_reine.png', combineCost: 850,
                          recipe: ['coeur_de_courage', 'mana_tear', 'life_crystal'],
                          stats: { maxHP: 200, maxMana: 300, manaRegenPct: 75, healEfficiency: 8, manaOnSpell: 55, manaOnSpellMax: 700 },
                          passive: 'Vos soins et boucliers sur vos alliés sont augmentés de 0,5% de votre Mana max. Chaque sort lancé augmente votre Mana max de 55 (max +700 au total). Lorsque le cap est atteint, la Couronne se transforme en Diadème de la Reine.' },

  diademe_de_la_reine: { tier: 4, categories: ['support', 'mage'], name: 'Diadème de la Reine', icon: 'img/items/diademe_de_la_reine.png', combineCost: 0,
                         recipe: [], notBuyable: true,
                         stats: { maxHP: 200, maxMana: 300, manaRegenPct: 75, healEfficiency: 8, manaOnSpell: 40, manaOnSpellMax: 700 },
                         passive: 'Vos soins et boucliers sur vos alliés sont augmentés de 0,5% de votre Mana max. Si un allié à 8 cases ou moins que vous avez soigné ou protégé d\'un bouclier lors des 2 derniers tours subit des dégâts, vous le soignez aussitôt de 0,8% de votre Mana max (3 tours de CD par allié).' },

  sceptre_de_mana: { tier: 3, notInUtil: true, categories: ['mage'], name: 'Sceptre de Mana',         icon: 'img/items/sceptre_de_mana.png',     combineCost: 450,
                     recipe: ['grimoire_magique', 'mana_tear', 'livre_incantations'],
                     stats: { ap: 70, cdReduction: 2, maxMana: 600, manaOnSpell: 55, manaOnSpellMax: 700 },
                     passive: 'Donne de l\'AP égale à 1% de votre Mana bonus. Chaque sort lancé augmente votre Mana max de 55 (max +700 au total). Lorsque le cap est atteint, le Sceptre se transforme en Sceptre de l\'Ange.' },

  sceptre_ange:    { tier: 4, categories: ['mage'], name: 'Sceptre de l\'Ange',      icon: 'img/items/sceptre_ange.png',        combineCost: 0,
                     recipe: [], notBuyable: true,
                     stats: { ap: 70, cdReduction: 2, maxMana: 300, manaOnSpell: 40, manaOnSpellMax: 700 },
                     passive: 'Donne de l\'AP égale à 2% de votre Mana bonus. Dernier Recours — Lorsque vos HP tombent sous 30%, vous gagnez un bouclier égal à 18% de votre Mana max pendant 3 tours (CD 8 tours).' },

  epee_de_mana:    { tier: 3, notInUtil: true, categories: ['dpt'], name: 'Épée de Mana',             icon: 'img/items/epee_de_mana.png',        combineCost: 1100,
                     recipe: ['mana_tear', 'marteau_sinad', 'short_sword'],
                     stats: { ad: 35, cdReduction: 1, maxMana: 500, manaOnSpell: 40, manaOnAutoAttack: 40, manaOnSpellMax: 700 },
                     passive: 'Donne de l\'AD égale à 2% de votre Mana max. Chaque sort lancé ou attaque de base augmente votre Mana max de 40 (max +700 au total). Lorsque le cap est atteint, l\'Épée se transforme en Épée de l\'Ange.' },

  epee_ange:       { tier: 4, categories: ['dpt'], name: 'Épée de l\'Ange',          icon: 'img/items/epee_ange.png',           combineCost: 0,
                     recipe: [], notBuyable: true,
                     stats: { ad: 35, cdReduction: 1, maxMana: 300, manaOnSpell: 15, manaOnSpellMax: 700 },
                     passive: 'Donne de l\'AD égale à 2% de votre Mana max. Vos sorts à dégâts physiques infligent 4% (3% à distance) de votre Mana max en dégâts physiques supplémentaires. Vos attaques de base infligent 1,2% de votre Mana max en dégâts physiques supplémentaires.' },

  // ─── TIER 3 — Assassin ──────────────────────────────────────

  lame_de_nargoth:     { tier: 3, notInUtil: true, categories: ['assassin'], name: 'Lame de Nargoth',          icon: 'img/items/lame_de_nargoth.png',     combineCost: 750,
                         recipe: ['dague_destructrice', 'marteau_sinad'],
                         stats: { ad: 60, cdReduction: 1 },
                         passive: 'Ignore 6% d\'armure adverse (peut devenir négative). Embuscade : si vous n\'avez pas infligé de dégâts à un ennemi depuis 2 tours, votre première attaque de base inflige 50 + 3×(votre réduction d\'armure fixe) dégâts magiques à la cible.' },

  // ─── TIER 3 — Mage ──────────────────────────────────────────

  livre_des_morts_vivants: { tier: 3, notInUtil: true, categories: ['mage'], name: 'Livre des Morts-Vivants', icon: 'img/items/livre_des_morts_vivants.png', combineCost: 400,
                             recipe: ['boule_du_demon', 'baton_magique', 'coeur_de_vie'],
                             stats: { ap: 80, cdReduction: 1, maxHP: 350 },
                             passive: 'Vos dégâts magiques appliquent Hémorragie à la cible pendant 1 tour (soins −50%).' },

  magic_sword:         { tier: 3, notInUtil: true, categories: ['mage'], name: 'Épée Magique',              icon: 'img/items/magic_sword.png',         combineCost: 250,
                         recipe: ['baton_magique', 'blue_blade'],
                         stats: { ap: 100, cdReduction: 1 },
                         passive: 'Vos attaques de base renforcées par un sort infligent 0,75×AP dégâts magiques supplémentaires.' },

  // ─── TIER 3 — Bruiser / Tank ────────────────────────────────

holy_trinity:        { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Trinité Sacrée', icon: 'img/items/holy_trinity.png', combineCost: 533,
                         recipe: ['blue_blade', 'white_walker_hammer', 'petit_arc'],
                         stats: { ad: 36, cdReduction: 1, extraAutoAttacks: 1, maxHP: 333 },
                         passive: 'Votre première attaque de base du tour sur un ennemi vous octroie 1 PM. UNIQUE — Lame Enchantée (ne se cumule pas avec les autres objets Lame Enchantée) : vos attaques renforcées par un sort infligent 3×AD de base dégâts physiques supplémentaires (1 fois par tour).' },


  echo_du_malin:       { tier: 3, notInUtil: true, categories: ['mage'], name: 'Écho du Malin',              icon: 'img/items/echo_du_malin.png',       combineCost: 450,
                         recipe: ['alternateur_de_puissance', 'grimoire_magique'],
                         stats: { ap: 100, cdReduction: 1, maxMana: 600 },
                         passive: 'Vos sorts à dégâts magiques infligent 70 + 0,1×AP dégâts magiques supplémentaires à la cible et aux ennemis à 5 cases ou moins (CD : 3 tours).' },

  faux_bleue_du_mal:   { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser'], name: 'Faux Bleue du Mal',  icon: 'img/items/faux_bleue_du_mal.png',   combineCost: 500,
                         recipe: ['blue_blade', 'small_crit_cape', 'marteau_sinad'],
                         stats: { ad: 50, cdReduction: 1, critChance: 25 },
                         passive: 'Chaque attaque de base récupère 7% du mana manquant. UNIQUE — Lame Enchantée (ne se cumule pas avec les autres objets Lame Enchantée) : vos attaques de base renforcées par un sort infligent 3×AD de base dégâts physiques supplémentaires (1 fois par tour).' },

  // ─── PATCH 1.7.0 (2026-12-11, objets fournis par l'utilisateur) ──────────────
  // Les passifs sont dans engine/game-state.js (recherche du nom de l'objet ou de « 1.7.0 »).

  grande_cape_antimagie: { tier: 2, categories: ['bruiser'], name: 'Grande Cape Antimagie', icon: 'img/items/grande_cape_antimagie.png', combineCost: 300,
                         recipe: ['small_antimagic_cape'],
                         stats: { mr: 12 } },

  plastron_du_gardien: { tier: 2, categories: ['bruiser'], name: 'Plastron du Gardien', icon: 'img/items/plastron_du_gardien.png', combineCost: 100,
                         recipe: ['small_armor', 'small_armor'],
                         stats: { armor: 17 } },

  hache_de_guerre:     { tier: 2, categories: ['bruiser', 'dpt'], name: 'Hache de Guerre', icon: 'img/items/hache_de_guerre.png', combineCost: 300,
                         recipe: ['short_sword', 'short_sword'],
                         stats: { ad: 25 },
                         passive: 'Votre première attaque de base du tour inflige 0,5×AD dégâts physiques supplémentaires à la cible et 0,4×AD (0,2×AD à distance) aux ennemis à 5 cases ou moins de celle-ci.' },

  masque_des_abysses:  { tier: 3, notInUtil: true, categories: ['bruiser', 'support'], name: 'Masque des Abysses', icon: 'img/items/masque_des_abysses.png', combineCost: 1000,
                         recipe: ['grande_cape_antimagie', 'coeur_de_vie'],
                         stats: { cdReduction: 1, maxHP: 350, mr: 15 },
                         passive: 'Les ennemis à 7 cases ou moins de vous subissent 12% de dégâts magiques supplémentaires (quelle que soit la source, alliés compris).' },

  epee_des_morts:      { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Épée des Morts', icon: 'img/items/epee_des_morts.png', combineCost: 275,
                         recipe: ['boule_de_piques', 'marteau_sinad', 'grande_pioche'],
                         stats: { cdReduction: 1, ad: 60, armor: 15 },
                         passive: '30% des dégâts reçus sont différés et subis sur vos 3 prochains tours (10% par tour). Si vous tuez un ennemi, ou si un ennemi que vous avez blessé dans les 3 derniers tours meurt, les dégâts différés restants sont annulés et vous récupérez 0,5×Armure % de vos HP max.' },

  nuit_du_fleau:       { tier: 3, notInUtil: true, categories: ['dpt', 'bruiser', 'assassin'], name: 'Nuit du Fléau', icon: 'img/items/nuit_du_fleau.png', combineCost: 625,
                         recipe: ['marteau_sinad', 'grande_pioche', 'short_sword'],
                         stats: { ad: 60, cdReduction: 1 },
                         passive: 'Toucher un ennemi avec 2 sorts à dégâts physiques en 3 tours ou moins lui inflige 6% de ses HP max (4% à distance) en dégâts physiques et vous donne un bouclier de 35% des dégâts infligés (3 tours). CD : 4 tours.' },

  casque_empereur_ninja: { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Casque de l\'Empereur Ninja', icon: 'img/items/casque_empereur_ninja.png', combineCost: 650,
                         recipe: ['ceinture_de_vie', 'moyenne_armure', 'grande_cape_antimagie'],
                         stats: { armor: 12, mr: 12, maxHP: 350 },
                         passive: 'Chaque tour où vous infligez ou recevez des dégâts : +3% Armure et +3% RM (5 cumuls, max +15%). Les cumuls disparaissent après 2 tours sans infliger ni recevoir de dégâts.' },

  ceinture_runique:    { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Ceinture Runique', icon: 'img/items/ceinture_runique.png', combineCost: 800,
                         recipe: ['cape_antimagie_moyenne', 'grande_cape_antimagie'],
                         stats: { mr: 20, maxHP: 400, hpRegenPct: 100 },
                         passive: 'Après 2 tours sans subir de dégâts magiques, vous gagnez un bouclier contre les dégâts magiques de 15% de vos HP max, jusqu\'à sa destruction (se recharge jusqu\'à 15% au maximum après 2 nouveaux tours sans dégâts magiques).' },

  masque_dieu_guerre:  { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Masque du Dieu de la Guerre', icon: 'img/items/masque_dieu_guerre.png', combineCost: 1000,
                         recipe: ['black_blade', 'black_blade'],
                         stats: { ad: 40, maxHP: 550 },
                         passive: 'Gagnez de l\'AD égale à 0–10% de vos HP manquants (le pourcentage monte de 0% à pleine vie jusqu\'à 10% à 0 HP).' },

  bouclier_anticritique: { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Bouclier Anticritique', icon: 'img/items/bouclier_anticritique.png', combineCost: 500,
                         recipe: ['plastron_du_gardien', 'ceinture_de_vie'],
                         stats: { armor: 20, maxHP: 350 },
                         passive: 'Réduit de 35% les dégâts des coups critiques reçus. Les ennemis à 3 cases ou moins de vous perdent 1 PM au début de leur tour.' },

  lance_du_heros:      { tier: 3, notInUtil: true, categories: ['bruiser', 'dpt'], name: 'Lance du Héros', icon: 'img/items/lance_du_heros.png', combineCost: 150,
                         recipe: ['hache_de_guerre', 'sceptre_de_vie', 'marteau_sinad'],
                         stats: { cdReduction: 1, ad: 65, lifeSteal: 12 },
                         passive: 'Votre première attaque de base du tour inflige 0,75×AD dégâts physiques supplémentaires à la cible et 0,4×AD (0,2×AD à distance) aux ennemis à 5 cases ou moins de celle-ci. Ces dégâts bénéficient de 100% de vol de vie.' },

  epee_du_dragon:      { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Épée du Dragon', icon: 'img/items/epee_du_dragon.png', combineCost: 675,
                         recipe: ['black_blade', 'grande_pioche', 'life_crystal'],
                         stats: { ad: 45, maxHP: 450, cdReduction: 1 },
                         passive: 'Toucher un ennemi avec un sort à dégâts physiques réduit de 1 la recharge de vos sorts (hors ultime).' },

  poing_de_rage:       { tier: 3, notInUtil: true, categories: ['bruiser'], name: 'Poing de Rage', icon: 'img/items/poing_de_rage.png', combineCost: 775,
                         recipe: ['grande_pioche', 'black_blade', 'life_crystal'],
                         stats: { maxHP: 400 },
                         passive: 'Vos ralentissements subis sont réduits de 1 PM. Vous gagnez de l\'AD bonus égale à 50% de votre AD de base. Si des dégâts vous font passer sous 30% de vos HP max, vous gagnez un bouclier de 60% de vos HP max qui perd 1/3 de sa valeur à chaque tour (CD : 8 tours).' },

  fouet_tranchant:     { tier: 3, notInUtil: true, categories: ['bruiser', 'dpt'], name: 'Fouet Tranchant', icon: 'img/items/fouet_tranchant.png', combineCost: 1000,
                         recipe: ['hache_de_guerre', 'white_walker_hammer'],
                         stats: { ad: 40, extraAutoAttacks: 1, maxHP: 450 },
                         passive: 'Votre première attaque de base du tour inflige 0,6×AD dégâts physiques supplémentaires à la cible et 0,4×AD (0,2×AD à distance) aux ennemis à 5 cases ou moins de celle-ci, et les ralentit de 1 PM.' },

  lance_de_lange:      { tier: 3, notInUtil: true, categories: ['bruiser', 'dpt'], name: 'Lance de l\'Ange', icon: 'img/items/lance_de_lange.png', combineCost: 900,
                         recipe: ['black_blade', 'marteau_sinad'],
                         stats: { cdReduction: 1, ad: 40, maxHP: 400 },
                         passive: 'Votre prochaine attaque de base est un coup critique à 0,6× les dégâts critiques normaux (×1,8, ou ×3,6 avec Lame d\'Infini) et vous soigne de 90% (45% à distance) des dégâts infligés + 4% de vos HP manquants. CD : 4 tours.' },

  lame_hachoir:        { tier: 3, notInUtil: true, categories: ['dpt'], name: 'Lame Hachoir', icon: 'img/items/lame_hachoir.png', combineCost: 1000,
                         recipe: ['petit_arc', 'grande_cape_antimagie'],
                         stats: { mr: 15, extraAutoAttacks: 1 },
                         passive: 'Vos ralentissements subis sont réduits de 1 PM. Vos attaques de base infligent 30 dégâts magiques supplémentaires.' },
};

// Assign id to each item
Object.keys(EQUIPMENT).forEach(id => { EQUIPMENT[id].id = id; });

// Compute totalCost recursively (combineCost + all component costs)
export function _itemTotalCost(id) {
  const item = EQUIPMENT[id];
  return item.combineCost + item.recipe.reduce((sum, cId) => sum + _itemTotalCost(cId), 0);
}
Object.keys(EQUIPMENT).forEach(id => { EQUIPMENT[id].totalCost = _itemTotalCost(id); });

// Returns a Set of T1 item ids that are direct or transitive components of itemId
export function _getAllT1Components(itemId, visited = new Set()) {
  if (visited.has(itemId)) return new Set();
  visited.add(itemId);
  const item = EQUIPMENT[itemId];
  const t1s = new Set();
  item.recipe.forEach(cId => {
    if (EQUIPMENT[cId].tier === 1) {
      t1s.add(cId);
    } else {
      _getAllT1Components(cId, visited).forEach(id => t1s.add(id));
    }
  });
  return t1s;
}
