-- Fictional GTA restaurants and menus (PRODUCT.md: no real restaurants, prices or customer data).
-- Users are NOT seeded here: the backend creates the demo accounts on first start from DEMO_PASSWORD,
-- so no password hash is stored in the repository.
-- Photos: free-licence stock (Unsplash/Pexels) bundled in the frontend image under /images/; they illustrate the
-- dishes and are not photos of these (fictional) restaurants. Credits and alt text: frontend/public/images/CREDITS.md.

INSERT INTO restaurants (name, cuisine, address, eta_min_minutes, eta_max_minutes, delivery_fee_cents, accent_colour, image_path, image_alt) VALUES
    ('Spadina Noodle Bar',      'Noodles', '418 Spadina Ave, Toronto, ON',      25, 35, 299, '#E8553D',
        '/images/restaurants/spadina-noodle-bar.jpg',
        'Bowls of noodle soup topped with chili oil, cilantro and scallions'),
    ('Ossington Taqueria',      'Mexican', '96 Ossington Ave, Toronto, ON',     30, 45, 399, '#2E6BE6',
        '/images/restaurants/ossington-taqueria.jpg',
        'Overhead view of steak tacos with salsa and a lime wedge on white plates'),
    ('Danforth Souvlaki House', 'Greek',   '1520 Danforth Ave, Toronto, ON',    20, 30, 249, '#1E9E6A',
        '/images/restaurants/danforth-souvlaki-house.jpg',
        'Greek grill platter with chicken and kebab skewers, fries, grilled cheese and olives');

INSERT INTO menu_items (restaurant_id, name, description, price_cents, available, image_path, image_alt)
SELECT r.id, m.name, m.description, m.price_cents, m.available, '/images/items/' || m.slug || '.jpg', m.image_alt
FROM (VALUES
    ( 1, 'Spadina Noodle Bar', 'Hand-pulled beef noodle soup', 'Slow-braised brisket, bok choy, chili oil on the side', 1650, true,
        'hand-pulled-beef-noodle-soup', 'Bowl of hand-pulled noodles in a spicy beef broth with chopsticks'),
    ( 2, 'Spadina Noodle Bar', 'Dan dan noodles',              'Sesame, minced pork, Sichuan pepper',                  1450, true,
        'dan-dan-noodles', 'Bowl of noodles topped with spiced minced pork and bok choy'),
    ( 3, 'Spadina Noodle Bar', 'Scallion pancake',             'Crisp layered flatbread with soy dip',                  750, true,
        'scallion-pancake', 'Golden scallion pancakes on a plate with sesame dipping sauce and green onions'),
    ( 4, 'Spadina Noodle Bar', 'Pork and chive dumplings (8)', 'Pan-fried, black vinegar dip',                         1100, true,
        'pork-and-chive-dumplings', 'Pan-fried dumplings on a blue plate with a bowl of dipping sauce'),
    ( 5, 'Spadina Noodle Bar', 'Cold cucumber salad',          'Garlic, rice vinegar, sesame',                          550, true,
        'cold-cucumber-salad', 'Smashed cucumber salad with cilantro, chili and peanuts on a white plate'),
    ( 6, 'Ossington Taqueria', 'Al pastor tacos (3)',          'Marinated pork, pineapple, onion, cilantro',           1500, true,
        'al-pastor-tacos', 'Row of al pastor tacos topped with cilantro and onion, with lime and salsa'),
    ( 7, 'Ossington Taqueria', 'Mushroom tacos (3)',           'Roasted oyster mushrooms, salsa verde',                1400, true,
        'mushroom-tacos', 'Blue corn tortilla topped with sautéed mushrooms, beside red salsa'),
    ( 8, 'Ossington Taqueria', 'Chips and guacamole',          'Made to order, lime and jalapeno',                      900, true,
        'chips-and-guacamole', 'Bowl of chunky guacamole next to tortilla chips'),
    ( 9, 'Ossington Taqueria', 'Elote',                        'Grilled corn, crema, cotija, chili',                    700, true,
        'elote', 'Mexican street corn with crumbled cheese, chili and cilantro, with a lime wedge'),
    (10, 'Ossington Taqueria', 'Horchata',                     'Cinnamon rice drink, 16 oz',                            500, false,
        'horchata', 'Glass of creamy horchata garnished with star anise'),
    (11, 'Danforth Souvlaki House', 'Chicken souvlaki plate',  'Two skewers, rice, salad, tzatziki, pita',              1895, true,
        'chicken-souvlaki-plate', 'Grilled chicken souvlaki with roast potatoes, cherry tomatoes and tzatziki'),
    (12, 'Danforth Souvlaki House', 'Pork gyro pita',          'Tomato, onion, tzatziki, fries inside',                1250, true,
        'pork-gyro-pita', 'Gyro wrap with sliced meat, tomato and herbs, with a cup of tzatziki'),
    (13, 'Danforth Souvlaki House', 'Spanakopita',             'Spinach and feta in filo',                              850, true,
        'spanakopita', 'Slices of spanakopita with flaky pastry and spinach and feta filling'),
    (14, 'Danforth Souvlaki House', 'Greek salad',             'Tomato, cucumber, olives, feta, oregano',              1100, true,
        'greek-salad', 'Greek salad of tomato, cucumber, onion and green pepper topped with feta and oregano')
) AS m(position, restaurant_name, name, description, price_cents, available, slug, image_alt)
JOIN restaurants r ON r.name = m.restaurant_name
ORDER BY m.position;
