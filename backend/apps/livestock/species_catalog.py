"""Référentiel des espèces livré avec l'application."""

# code, nom, catégorie, production, gestation/incubation (j), cycle type (j)
SPECIES = [
    ("poulet-chair", "Poulet de chair", "poultry", "meat", 21, 42),
    ("poule-pondeuse", "Poule pondeuse", "poultry", "eggs", 21, 500),
    ("poulet-reproducteur", "Poulet reproducteur", "poultry", "breeding", 21, 420),
    ("poulet-fermier", "Poulet fermier / label", "poultry", "meat", 21, 84),
    ("dinde", "Dinde", "poultry", "meat", 28, 112),
    ("canard", "Canard", "poultry", "meat", 28, 56),
    ("pintade", "Pintade", "poultry", "meat", 27, 84),
    ("caille", "Caille", "poultry", "eggs", 17, 365),
    ("porc-engraissement", "Porc d'engraissement", "pig", "meat", None, 120),
    ("truie", "Truie reproductrice", "pig", "breeding", 114, None),
    ("porcelet", "Porcelet (post-sevrage)", "pig", "meat", None, 50),
    ("vache-laitiere", "Vache laitière", "cattle", "milk", 283, 305),
    ("bovin-viande", "Bovin viande", "cattle", "meat", 283, None),
    ("veau", "Veau / taurillon", "cattle", "meat", None, 365),
    ("brebis-viande", "Ovin viande", "sheep", "meat", 150, None),
    ("brebis-laitiere", "Brebis laitière", "sheep", "milk", 150, 210),
    ("chevre-laitiere", "Chèvre laitière", "goat", "milk", 150, 280),
    ("caprin-viande", "Caprin viande", "goat", "meat", 150, None),
    ("lapin", "Lapin", "rabbit", "meat", 31, 75),
    ("tilapia", "Tilapia", "fish", "meat", None, 180),
    ("silure", "Silure / Clarias", "fish", "meat", None, 180),
]
