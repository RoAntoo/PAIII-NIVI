import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TASK_CATEGORIES, TASK_CATEGORY_LABELS, TaskCategory } from '../domain/task.models';

@Component({
  selector: 'app-task-categories',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="category-picker">
      <legend class="form-label"><i class="bi bi-tag" aria-hidden="true"></i> Categoría</legend>
      <div class="category-grid">
        @for (category of categories; track category) {
          <label>
            <input type="radio" name="task-category" [value]="category" [formControl]="control()">
            <span>
              <i [class]="'bi bi-' + icons[category] + ' category-icon'" aria-hidden="true"></i>
              <i class="bi bi-check2 category-selected" aria-hidden="true"></i>
              {{ labels[category] }}
            </span>
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host { display: block; margin-bottom: 16px; }
    legend { font-size: 1rem; }
    .category-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr)); gap: 7px; }
    label { position: relative; min-width: 0; }
    input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
    label span { min-height: 48px; display: flex; justify-content: center; align-items: center; gap: 6px; padding: 5px 7px; border: 1px solid var(--nivi-field-border); border-radius: var(--nivi-pill); background: var(--nivi-surface); font-size: .875rem; font-weight: 700; }
    .category-selected, input:checked + span .category-icon { display: none; }
    input:checked + span .category-selected { display: inline; }
    input:checked + span { background: var(--nivi-action); border-color: var(--nivi-action); color: var(--nivi-white); }
    input:focus-visible + span { outline: 2px solid var(--nivi-text); outline-offset: 2px; }
    input:disabled + span { background: var(--nivi-disabled); border-color: var(--nivi-disabled); color: var(--nivi-disabled-text); }
  `,
})
export class TaskCategoriesComponent {
  readonly control = input.required<FormControl<TaskCategory | null>>();
  readonly categories = TASK_CATEGORIES;
  readonly labels = TASK_CATEGORY_LABELS;
  readonly icons: Record<TaskCategory, string> = {
    GENERAL: 'check2-circle', COMPRAS: 'cart3', SALUD: 'heart-pulse',
    ESTUDIO: 'mortarboard', TRABAJO: 'briefcase', OTRA: 'three-dots',
  };
}
