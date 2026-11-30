import { classifyIntent } from './intent-classifier';

describe('classifyIntent', () => {
  it.each([
    ['Comprar tornillos', 'HARDWARE', 'clear'],
    ['Comprar una herramienta', 'HARDWARE', 'clear'],
    ['Pasar por la FERRETERÍA', 'HARDWARE', 'clear'],
    ['Hacerme análisis de sangre', 'LABORATORY', 'clear'],
    ['Realizar analisis de sangre', 'LABORATORY', 'clear'],
    ['Retirar los análisis', 'LABORATORY', 'ambiguous'],
    ['Retirar los análisis; retirar los análisis de sangre', 'LABORATORY', 'clear'],
    ['Retirar los análisis de sangre; retirar los análisis', 'LABORATORY', 'clear'],
    ['Comprar medicamentos', 'PHARMACY', 'clear'],
    ['Comprar un remedio', 'PHARMACY', 'clear'],
    ['No comprar tornillos, pero ir a la farmacia', 'PHARMACY', 'clear'],
    ['Comprar tornillos y no buscar medicamentos', 'HARDWARE', 'clear'],
    ['Comprar pantalones', 'CLOTHING', 'clear'],
    ['Comprar un pantalón y dos remeras', 'CLOTHING', 'clear'],
    ['Comprar harina 000', 'GROCERY', 'clear'],
    ['Comprar pan y leche', 'GROCERY', 'clear'],
    ['Pasar por el almacén', 'GROCERY', 'clear'],
  ])('classifies %s', (title, category, confidence) => {
    expect(classifyIntent(title)).toEqual({ category, confidence });
  });

  it.each([
    'No comprar tornillos',
    'Nunca ir a la farmacia',
    'Buscar información sobre hospitales',
    'Retirar el análisis de datos',
    'Estudiar Programación Avanzada',
    'No comprar harina',
    'Comprar pantalones por internet',
    'Comprar ropa y comprar harina',
    'Comprar tornillos por internet',
    'Comprar tornillos y comprar medicamentos',
  ])('skips %s', title => {
    expect(classifyIntent(title)).toBeNull();
  });
});
