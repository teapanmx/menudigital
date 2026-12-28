import { makeSvgDish } from './config.js';

export const SEED_CATEGORIES = [
  { id: 'cat-hotchos', name: 'Hotchos', color: 'RED', sort_order: 1, icon: '🌭' },
  { id: 'cat-burgers', name: 'Hamburguesas', color: 'ORANGE', sort_order: 2, icon: '🍔' },
  { id: 'cat-extras', name: 'Papas y Extras', color: 'YELLOW', sort_order: 3, icon: '🍟' },
  { id: 'cat-bebidas', name: 'Bebidas', color: 'BLUE', sort_order: 4, icon: '🥤' }
];

export const SEED_MODIFIERS = [
  {
    id: 'mod-extras-hotcho',
    name: 'Extras Hotcho',
    modifier_options: [
      { id: 'opt-h-tocino', name: 'Tocino extra crujiente', price: 18 },
      { id: 'opt-h-queso', name: 'Queso cheddar fundido', price: 15 },
      { id: 'opt-h-cebolla', name: 'Cebolla caramelizada', price: 10 },
      { id: 'opt-h-pina', name: 'Piña asada', price: 12 },
      { id: 'opt-h-chorizo', name: 'Chorizo artesanal', price: 22 },
      { id: 'opt-h-salchicha', name: 'Doble salchicha', price: 28 }
    ]
  },
  {
    id: 'mod-extras-burger',
    name: 'Extras Hamburguesa',
    modifier_options: [
      { id: 'opt-b-carne', name: 'Carne smash extra (100g)', price: 45 },
      { id: 'opt-b-tocino', name: 'Tocino ahumado', price: 20 },
      { id: 'opt-b-queso', name: 'Queso americano extra', price: 14 },
      { id: 'opt-b-aros', name: 'Aros de cebolla (2 pzas)', price: 15 },
      { id: 'opt-b-aguacate', name: 'Aguacate en láminas', price: 18 }
    ]
  },
  {
    id: 'mod-salsas',
    name: 'Salsas y Aderezos',
    modifier_options: [
      { id: 'opt-s-catsup', name: 'Cátsup', price: 0 },
      { id: 'opt-s-mostaza', name: 'Mostaza clásica', price: 0 },
      { id: 'opt-s-mayo', name: 'Mayonesa casera', price: 0 },
      { id: 'opt-s-rincon', name: 'Salsa Rincón (picosa)', price: 0 },
      { id: 'opt-s-chipotle', name: 'Aderezo chipotle', price: 8 },
      { id: 'opt-s-bbq', name: 'BBQ ahumada', price: 8 }
    ]
  },
  {
    id: 'mod-sin',
    name: 'Preferencias / Sin',
    modifier_options: [
      { id: 'opt-no-cebolla', name: 'Sin cebolla', price: 0 },
      { id: 'opt-no-jitomate', name: 'Sin jitomate', price: 0 },
      { id: 'opt-no-jalapeno', name: 'Sin jalapeño', price: 0 },
      { id: 'opt-no-pepinillo', name: 'Sin pepinillos', price: 0 },
      { id: 'opt-no-mayo', name: 'Sin mayonesa', price: 0 }
    ]
  },
  {
    id: 'mod-tamano-bebida',
    name: 'Tamaño de bebida',
    modifier_options: [
      { id: 'opt-d-med', name: 'Mediana 500 ml', price: 0 },
      { id: 'opt-d-gde', name: 'Grande 750 ml', price: 15 }
    ]
  }
];

export const SEED_ITEMS = [
  {
    id: 'item-hotcho-clasico',
    item_name: 'Hotcho del Rincón Clásico',
    description: 'Salchicha de res envuelta en tocino dorado, pan brioche suave, jitomate, cebolla asada, jalapeño y crema.',
    category_id: 'cat-hotchos',
    image_url: './assets/hotcho.jpg',
    fallback_image: makeSvgDish('Hotcho Clásico', '🌭', '#8C1D13', '#2B1410'),
    badge: 'Top ventas',
    available: true,
    modifier_ids: ['mod-extras-hotcho', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-hc-ind', sku: 'HC-IND', name: 'Individual', price: 65 },
      { variant_id: 'var-hc-cmb', sku: 'HC-CMB', name: 'Combo + Papas y Refresco', price: 120 }
    ]
  },
  {
    id: 'item-hotcho-norteno',
    item_name: 'Hotcho Norteño Quesoso',
    description: 'Salchicha con tocino, lluvia de queso cheddar derretido, cebolla caramelizada, chorizo a la plancha y chipotle.',
    category_id: 'cat-hotchos',
    image_url: './assets/hotcho.jpg',
    fallback_image: makeSvgDish('Hotcho Norteño', '🔥', '#B33F0F', '#23130E'),
    badge: 'Favorito',
    available: true,
    modifier_ids: ['mod-extras-hotcho', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-hn-ind', sku: 'HN-IND', name: 'Individual', price: 85 },
      { variant_id: 'var-hn-cmb', sku: 'HN-CMB', name: 'Combo + Papas y Refresco', price: 139 }
    ]
  },
  {
    id: 'item-hotcho-hawaiano',
    item_name: 'Hotcho Hawaiano al Grill',
    description: 'Envuelto en tocino con piña caramelizada al carbón, jamón a la plancha, queso Oaxaca y salsa BBQ dulce.',
    category_id: 'cat-hotchos',
    image_url: makeSvgDish('Hotcho Hawaiano', '🍍', '#A65E14', '#26180F'),
    fallback_image: makeSvgDish('Hotcho Hawaiano', '🍍', '#A65E14', '#26180F'),
    badge: '',
    available: true,
    modifier_ids: ['mod-extras-hotcho', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-hh-ind', sku: 'HH-IND', name: 'Individual', price: 78 },
      { variant_id: 'var-hh-cmb', sku: 'HH-CMB', name: 'Combo + Papas y Refresco', price: 132 }
    ]
  },
  {
    id: 'item-hotcho-chili',
    item_name: 'Chili Hotcho Explosivo',
    description: 'Bañado en chili con carne casero, queso líquido, jalapeños encurtidos y cebolla morada crujiente.',
    category_id: 'cat-hotchos',
    image_url: makeSvgDish('Chili Hotcho', '🌶️', '#7F1212', '#1F0F0D'),
    fallback_image: makeSvgDish('Chili Hotcho', '🌶️', '#7F1212', '#1F0F0D'),
    badge: 'Picoso',
    available: true,
    modifier_ids: ['mod-extras-hotcho', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-ch-ind', sku: 'CH-IND', name: 'Individual', price: 89 },
      { variant_id: 'var-ch-cmb', sku: 'CH-CMB', name: 'Combo + Papas y Refresco', price: 145 }
    ]
  },
  {
    id: 'item-burger-smash',
    item_name: 'Doble Smash del Rincón',
    description: 'Doble carne de res smash con costra crujiente, doble queso americano, tocino, pepinillos, cebolla y salsa especial.',
    category_id: 'cat-burgers',
    image_url: './assets/burger.jpg',
    fallback_image: makeSvgDish('Doble Smash', '🍔', '#9E3211', '#211411'),
    badge: 'Más pedida',
    available: true,
    modifier_ids: ['mod-extras-burger', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-bs-ind', sku: 'BS-IND', name: 'Individual', price: 119 },
      { variant_id: 'var-bs-cmb', sku: 'BS-CMB', name: 'Combo + Papas y Refresco', price: 169 }
    ]
  },
  {
    id: 'item-burger-clasica',
    item_name: 'Clásica al Carbón',
    description: '150g de res sazonada al carbón, queso cheddar, lechuga fresca, jitomate, cebolla morada y mayonesa de la casa.',
    category_id: 'cat-burgers',
    image_url: './assets/burger.jpg',
    fallback_image: makeSvgDish('Clásica Carbón', '🍔', '#6D3518', '#1D1410'),
    badge: '',
    available: true,
    modifier_ids: ['mod-extras-burger', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-bc-ind', sku: 'BC-IND', name: 'Individual', price: 95 },
      { variant_id: 'var-bc-cmb', sku: 'BC-CMB', name: 'Combo + Papas y Refresco', price: 145 }
    ]
  },
  {
    id: 'item-burger-bbq',
    item_name: 'BBQ Bacon Monster',
    description: 'Doble carne, tocino grueso caramelizado, aros de cebolla crujientes, queso monterrey y baño de salsa BBQ ahumada.',
    category_id: 'cat-burgers',
    image_url: makeSvgDish('BBQ Monster', '🥓', '#732914', '#1E110E'),
    fallback_image: makeSvgDish('BBQ Monster', '🥓', '#732914', '#1E110E'),
    badge: 'Especial',
    available: true,
    modifier_ids: ['mod-extras-burger', 'mod-salsas', 'mod-sin'],
    variants: [
      { variant_id: 'var-bbq-ind', sku: 'BBQ-IND', name: 'Individual', price: 135 },
      { variant_id: 'var-bbq-cmb', sku: 'BBQ-CMB', name: 'Combo + Papas y Refresco', price: 185 }
    ]
  },
  {
    id: 'item-papas-rincon',
    item_name: 'Papas del Rincón Cargadas',
    description: 'Papas corte gajo bañadas en queso cheddar, trozos de tocino crujiente, jalapeño y aderezo chipotle.',
    category_id: 'cat-extras',
    image_url: makeSvgDish('Papas Cargadas', '🍟', '#9C640C', '#24180A'),
    fallback_image: makeSvgDish('Papas Cargadas', '🍟', '#9C640C', '#24180A'),
    badge: 'Para compartir',
    available: true,
    modifier_ids: ['mod-salsas'],
    variants: [
      { variant_id: 'var-pr-med', sku: 'PR-MED', name: 'Orden mediana', price: 65 },
      { variant_id: 'var-pr-gde', sku: 'PR-GDE', name: 'Orden familiar', price: 98 }
    ]
  },
  {
    id: 'item-aros-cebolla',
    item_name: 'Aros de Cebolla Crujientes',
    description: '8 aros empanizados al momento, acompañados de aderezo chipotle o BBQ a elegir.',
    category_id: 'cat-extras',
    image_url: makeSvgDish('Aros de Cebolla', '🧅', '#875111', '#21150C'),
    fallback_image: makeSvgDish('Aros de Cebolla', '🧅', '#875111', '#21150C'),
    badge: '',
    available: true,
    modifier_ids: ['mod-salsas'],
    variants: [
      { variant_id: 'var-ac-8', sku: 'AC-8', name: '8 piezas', price: 52 }
    ]
  },
  {
    id: 'item-refresco',
    item_name: 'Refresco Bien Frío',
    description: 'Coca-Cola, Sprite, Fanta o Mundet bien helado.',
    category_id: 'cat-bebidas',
    image_url: makeSvgDish('Refresco Frío', '🥤', '#1D4E89', '#0F1A2B'),
    fallback_image: makeSvgDish('Refresco Frío', '🥤', '#1D4E89', '#0F1A2B'),
    badge: '',
    available: true,
    modifier_ids: [],
    variants: [
      { variant_id: 'var-ref-coca', sku: 'REF-CC', name: 'Coca-Cola 355ml', price: 28 },
      { variant_id: 'var-ref-spr', sku: 'REF-SP', name: 'Sprite 355ml', price: 28 },
      { variant_id: 'var-ref-fan', sku: 'REF-FN', name: 'Fanta Naranja 355ml', price: 28 },
      { variant_id: 'var-ref-mun', sku: 'REF-MN', name: 'Mundet Manzana 355ml', price: 28 }
    ]
  },
  {
    id: 'item-agua-fresca',
    item_name: 'Agua Fresca Natural',
    description: 'Preparada al día con fruta natural. Horchata con canela o jamaica fría.',
    category_id: 'cat-bebidas',
    image_url: makeSvgDish('Agua Fresca', '🍹', '#7C2047', '#1F111A'),
    fallback_image: makeSvgDish('Agua Fresca', '🍹', '#7C2047', '#1F111A'),
    badge: 'Artesanal',
    available: true,
    modifier_ids: ['mod-tamano-bebida'],
    variants: [
      { variant_id: 'var-af-hor', sku: 'AF-HOR', name: 'Horchata', price: 32 },
      { variant_id: 'var-af-jam', sku: 'AF-JAM', name: 'Jamaica', price: 32 }
    ]
  }
];

export function createSampleOrders() {
  const now = Date.now();
  return [
    {
      id: 'ord-demo-1001',
      folio: 'HDR-1001',
      status: 'new',
      order_type: 'delivery',
      customer_name: 'Mariana López',
      customer_phone: '5543218765',
      address: 'Calle Juárez #48, Depto 3B, Centro',
      table_number: '',
      payment_method: 'transfer',
      payment_type_id: 'pay-transfer-demo',
      notes: 'Tocar el timbre 2 veces, salsa aparte porfa.',
      items: [
        {
          item_id: 'item-hotcho-norteno',
          variant_id: 'var-hn-cmb',
          item_name: 'Hotcho Norteño Quesoso',
          variant_name: 'Combo + Papas y Refresco',
          sku: 'HN-CMB',
          quantity: 2,
          unit_price: 139,
          modifiers: [
            { modifier_option_id: 'opt-h-tocino', name: 'Tocino extra crujiente', price: 18 },
            { modifier_option_id: 'opt-s-rincon', name: 'Salsa Rincón (picosa)', price: 0 }
          ],
          line_total: 314,
          note: 'Bien doradito el tocino'
        }
      ],
      subtotal: 314,
      delivery_fee: 0,
      total: 314,
      source: 'PWA',
      loyverse_status: 'pending',
      loyverse_receipt_number: null,
      loyverse_error: null,
      printed_count: 0,
      whatsapp_sent: false,
      created_at: new Date(now - 3 * 60000).toISOString(),
      updated_at: new Date(now - 3 * 60000).toISOString()
    },
    {
      id: 'ord-demo-1002',
      folio: 'HDR-1002',
      status: 'preparing',
      order_type: 'pickup',
      customer_name: 'Carlos Méndez',
      customer_phone: '5587651234',
      address: '',
      table_number: '',
      payment_method: 'cash',
      payment_type_id: 'pay-cash-demo',
      notes: 'Paso en 15 minutos',
      items: [
        {
          item_id: 'item-burger-smash',
          variant_id: 'var-bs-ind',
          item_name: 'Doble Smash del Rincón',
          variant_name: 'Individual',
          sku: 'BS-IND',
          quantity: 1,
          unit_price: 119,
          modifiers: [
            { modifier_option_id: 'opt-b-aguacate', name: 'Aguacate en láminas', price: 18 },
            { modifier_option_id: 'opt-no-cebolla', name: 'Sin cebolla', price: 0 }
          ],
          line_total: 137,
          note: ''
        },
        {
          item_id: 'item-agua-fresca',
          variant_id: 'var-af-hor',
          item_name: 'Agua Fresca Natural',
          variant_name: 'Horchata',
          sku: 'AF-HOR',
          quantity: 1,
          unit_price: 32,
          modifiers: [
            { modifier_option_id: 'opt-d-gde', name: 'Grande 750 ml', price: 15 }
          ],
          line_total: 47,
          note: ''
        }
      ],
      subtotal: 184,
      delivery_fee: 0,
      total: 184,
      source: 'PWA',
      loyverse_status: 'synced',
      loyverse_receipt_number: 'DEMO-0042',
      loyverse_error: null,
      printed_count: 1,
      whatsapp_sent: true,
      created_at: new Date(now - 9 * 60000).toISOString(),
      updated_at: new Date(now - 5 * 60000).toISOString()
    }
  ];
}
