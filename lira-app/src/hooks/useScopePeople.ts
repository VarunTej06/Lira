import { useEffect, useState } from 'react';
import { loadPeople, onPeopleChanged, peopleOfScope, type PeopleData, type ScopePeople } from '../utils/peopleStore';
import { useResetWhen } from './useResetWhen';

export interface ScopePeopleState { all: PeopleData; scope: ScopePeople }

const read = (owner: string): ScopePeopleState => ({ all: loadPeople(), scope: peopleOfScope(owner) });

/** Everyone and everything linked to one space or project, read again whenever people, teams or links change here or in another tab. */
export function useScopePeople(owner: string): ScopePeopleState {
  const [state, setState] = useState(() => read(owner));
  useResetWhen([owner], () => setState(read(owner)));
  useEffect(() => onPeopleChanged(() => setState(read(owner))), [owner]);
  return state;
}
