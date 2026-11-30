import { useEffect, useState } from 'react';
import { loadPeople, onPeopleChanged, type PeopleData } from '../utils/peopleStore';

/** The people and teams, read again whenever they change here or in another tab. */
export function usePeopleAndTeams(): PeopleData {
  const [data, setData] = useState<PeopleData>(loadPeople);
  useEffect(() => onPeopleChanged(() => setData(loadPeople())), []);
  return data;
}
