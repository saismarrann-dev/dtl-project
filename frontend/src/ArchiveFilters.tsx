import { RotateCcw } from 'lucide-react';
import { BRANCHES, SEMESTERS, SUBJECTS, semesterLabel } from './Curriculum';

export type FacetKey = 'department' | 'semester' | 'subject' | 'theme' | 'category';
export type Scope = Record<FacetKey, string>;
export type Facets = Record<FacetKey, Record<string, number>>;
export const facetKeys: FacetKey[] = ['department', 'semester', 'subject', 'theme', 'category'];
export const emptyScope: Scope = { department: '', semester: '', subject: '', theme: '', category: '' };

export function readScope(params: URLSearchParams): Scope {
  return { category: params.get('category') ?? '', department: params.get('department') ?? '', semester: params.get('semester') ?? '',
    subject: params.get('subject') ?? '', theme: params.get('theme') ?? '' };
}

export function applyScope(params: URLSearchParams, scope: Scope) {
  facetKeys.forEach(key => scope[key] ? params.set(key, scope[key]) : params.delete(key));
  return params;
}

export function ArchiveFilters({ value, counts, onChange }: {
  value: Scope; counts?: Facets; onChange: (scope: Scope) => void;
}) {
  const fields: [FacetKey, string, string[]][] = [
    ['department', 'Branch', BRANCHES], ['semester', 'Semester', SEMESTERS.map(String)],
    ['subject', 'Subject', SUBJECTS], ['theme', 'Topic', []], ['category', 'Project type', []],
  ];
  return <section className="archive-facets" aria-label="Project filters">
    {fields.map(([key, label, defaults]) => {
      const choices = [...new Set([...defaults, ...Object.keys(counts?.[key] ?? {}), value[key]].filter(Boolean))];
      return <label key={key}>{label}<select aria-label={label} value={value[key]} onChange={event => onChange({ ...value, [key]: event.target.value })}>
        <option value="">All {label.toLowerCase()}{key === 'department' ? 'es' : 's'}</option>
        {choices.map(choice => {
          const count = counts?.[key]?.[choice];
          return <option key={choice} value={choice} disabled={count === 0 && choice !== value[key]}>
            {key === 'semester' ? semesterLabel(Number(choice)) : choice}{count === undefined ? '' : ` (${count})`}
          </option>;
        })}
      </select></label>;
    })}
    <button type="button" className="secondary" disabled={!Object.values(value).some(Boolean)} onClick={() => onChange(emptyScope)}>
      <RotateCcw size={15}/> Clear
    </button>
  </section>;
}
