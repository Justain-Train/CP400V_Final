-- Fictional GTA restaurants and menus (PRODUCT.md: no real restaurants, prices or customer data).
-- Users are NOT seeded here: the backend creates the demo accounts on first start from DEMO_PASSWORD,
-- so no password hash is stored in the repository.

INSERT INTO restaurants (name, cuisine, address, eta_min_minutes, eta_max_minutes, delivery_fee_cents, accent_colour) VALUES
    ('Spadina Noodle Bar',      'Noodles', '418 Spadina Ave, Toronto, ON',      25, 35, 299, '#E8553D'),
    ('Ossington Taqueria',      'Mexican', '96 Ossington Ave, Toronto, ON',     30, 45, 399, '#2E6BE6'),
    ('Danforth Souvlaki House', 'Greek',   '1520 Danforth Ave, Toronto, ON',    20, 30, 249, '#1E9E6A');

INSERT INTO menu_items (restaurant_id, name, description, price_cents, available)
SELECT r.id, m.name, m.description, m.price_cents, m.available
FROM (VALUES
    ( 1, 'Spadina Noodle Bar', 'Hand-pulled beef noodle soup', 'Slow-braised brisket, bok choy, chili oil on the side', 1650, true),
    ( 2, 'Spadina Noodle Bar', 'Dan dan noodles',              'Sesame, minced pork, Sichuan pepper',                  1450, true),
    ( 3, 'Spadina Noodle Bar', 'Scallion pancake',             'Crisp layered flatbread with soy dip',                  750, true),
    ( 4, 'Spadina Noodle Bar', 'Pork and chive dumplings (8)', 'Pan-fried, black vinegar dip',                         1100, true),
    ( 5, 'Spadina Noodle Bar', 'Cold cucumber salad',          'Garlic, rice vinegar, sesame',                          550, true),
    ( 6, 'Ossington Taqueria', 'Al pastor tacos (3)',          'Marinated pork, pineapple, onion, cilantro',           1500, true),
    ( 7, 'Ossington Taqueria', 'Mushroom tacos (3)',           'Roasted oyster mushrooms, salsa verde',                1400, true),
    ( 8, 'Ossington Taqueria', 'Chips and guacamole',          'Made to order, lime and jalapeno',                      900, true),
    ( 9, 'Ossington Taqueria', 'Elote',                        'Grilled corn, crema, cotija, chili',                    700, true),
    (10, 'Ossington Taqueria', 'Horchata',                     'Cinnamon rice drink, 16 oz',                            500, false),
    (11, 'Danforth Souvlaki House', 'Chicken souvlaki plate',  'Two skewers, rice, salad, tzatziki, pita',              1895, true),
    (12, 'Danforth Souvlaki House', 'Pork gyro pita',          'Tomato, onion, tzatziki, fries inside',                1250, true),
    (13, 'Danforth Souvlaki House', 'Spanakopita',             'Spinach and feta in filo',                              850, true),
    (14, 'Danforth Souvlaki House', 'Greek salad',             'Tomato, cucumber, olives, feta, oregano',              1100, true)
) AS m(position, restaurant_name, name, description, price_cents, available)
JOIN restaurants r ON r.name = m.restaurant_name
ORDER BY m.position;
