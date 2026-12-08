import { Breed, Color, Decision, Listing, MatchResult, Organization, Payment, Photo, Species, Tariff, User } from '../../domain/models';

/** «База данных» в памяти: общий набор таблиц для всех репозиториев (используется в тестах и демо-режиме). */
export class InMemoryDatabase {
  users: User[] = []; organizations: Organization[] = []; listings: Listing[] = []; photos: Photo[] = [];
  decisions: Decision[] = []; matches: MatchResult[] = []; payments: Payment[] = [];
  tariffs: Tariff[] = []; species: Species[] = []; breeds: Breed[] = []; colors: Color[] = [];
  private sequences = new Map<string, number>();

  nextId(table: string): number {
    const next = (this.sequences.get(table) ?? 0) + 1;
    this.sequences.set(table, next);
    return next;
  }

  /** Справочники из скрипта БД (лабораторная работа № 7). */
  seedReference(): this {
    this.species = [{ id: 1, name: 'Собака' }, { id: 2, name: 'Кошка' }];
    const breeds: Array<[number, string]> = [[1, 'Метис / беспородная'], [1, 'Немецкая овчарка'], [1, 'Спаниель'], [1, 'Такса'], [1, 'Лабрадор'], [2, 'Беспородная'], [2, 'Британская'], [2, 'Сиамская'], [2, 'Мейн-кун']];
    this.breeds = breeds.map(([speciesId, name], i) => ({ id: i + 1, speciesId, name }));
    this.colors = ['Чёрный', 'Белый', 'Серый', 'Рыжий', 'Коричневый', 'Палевый', 'Чёрно-рыжий', 'Бело-серый', 'Трёхцветный', 'Другой'].map((name, i) => ({ id: i + 1, name }));
    this.tariffs = [
      { id: 1, code: 'BASE', title: 'Базовый поиск', radiusKm: 5, price: 0, currency: 'BYN' },
      { id: 2, code: 'TURBO', title: 'Турбо-поиск', radiusKm: 20, price: 10, currency: 'BYN' },
    ];
    return this;
  }
}
