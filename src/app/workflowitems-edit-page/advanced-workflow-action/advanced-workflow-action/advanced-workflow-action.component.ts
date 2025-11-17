import { Location } from '@angular/common';
import {
  Component,
  OnInit,
} from '@angular/core';
import {
  ActivatedRoute,
  Router,
} from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

import { RequestService } from '../../../core/data/request.service';
import { WorkflowActionDataService } from '../../../core/data/workflow-action-data.service';
import { RouteService } from '../../../core/services/route.service';
import { getFirstSucceededRemoteDataPayload } from '../../../core/shared/operators';
import { WorkflowItemDataService } from '../../../core/submission/workflowitem-data.service';
import { ClaimedTaskDataService } from '../../../core/tasks/claimed-task-data.service';
import { ProcessTaskResponse } from '../../../core/tasks/models/process-task-response';
import { WorkflowAction } from '../../../core/tasks/models/workflow-action-object.model';
import { NotificationsService } from '../../../shared/notifications/notifications.service';
import { WorkflowItemActionPageDirective } from '../../workflow-item-action-page.component';

/**
 * Abstract component for rendering an advanced claimed task's workflow page
 * 
 * ✅ Atualizado para suportar envio de orientador (advisor).
 */
@Component({
  selector: 'ds-advanced-workflow-action',
  standalone: true,
  template: '',
})
export abstract class AdvancedWorkflowActionComponent extends WorkflowItemActionPageDirective implements OnInit {

  workflowAction$: Observable<WorkflowAction>;

  constructor(
    protected route: ActivatedRoute,
    protected workflowItemService: WorkflowItemDataService,
    protected router: Router,
    protected routeService: RouteService,
    protected notificationsService: NotificationsService,
    protected translationService: TranslateService,
    protected workflowActionService: WorkflowActionDataService,
    protected claimedTaskDataService: ClaimedTaskDataService,
    protected requestService: RequestService,
    protected location: Location,
  ) {
    super(route, workflowItemService, router, routeService, notificationsService, translationService, requestService, location);
  }

  ngOnInit(): void {
    super.ngOnInit();
    this.workflowAction$ = this.workflowActionService.findById(this.route.snapshot.queryParams.workflow).pipe(
      getFirstSucceededRemoteDataPayload(),
    );
  }

/**
 * Performs the action and shows a notification based on the outcome of the action.
 *
 * 🔹 Atualizado para permitir envio de orientador junto com revisores.
 */
performAction(): void {
  const taskId = this.route.snapshot.queryParams.claimedTask;
  const body = this.createBody();

  const hasAdvisor = !!(body && body.advisor);

  // Força tipo genérico para unificar retorno dos dois serviços
  let request$: Observable<any>;

  if (hasAdvisor) {
    request$ = this.workflowActionService.performActionWithAdvisor(taskId, body) as unknown as Observable<any>;
  } else {
    request$ = this.claimedTaskDataService.submitTask(taskId, body) as unknown as Observable<any>;
  }

  request$
    .pipe(
      map((response: any) => {
        // Caso padrão do submitTask()
        if (response && typeof response.hasSucceeded === 'boolean') {
          return response.hasSucceeded;
        }

        // Caso do performActionWithAdvisor (RemoteData)
        if (response && response.payload) {
          return true;
        }

        return false;
      }),
      catchError(() => of(false))
    )
    .subscribe((successful: boolean) => {
      if (successful) {
        const title = this.translationService.get('workflow-item.' + this.type + '.notification.success.title');
        const content = this.translationService.get('workflow-item.' + this.type + '.notification.success.content');
        this.notificationsService.success(title, content);
        this.previousPage();
      } else {
        const title = this.translationService.get('workflow-item.' + this.type + '.notification.error.title');
        const content = this.translationService.get('workflow-item.' + this.type + '.notification.error.content');
        this.notificationsService.error(title, content);
      }
    });
}

  /**
   * Abstract method — cada ação deve definir o corpo da requisição.
   * Exemplo:
   * {
   *   submit_select_reviewer: true,
   *   eperson: [...],
   *   advisor: 'uuid'
   * }
   */
  abstract createBody(): any;

}
