import {
  AsyncPipe,
  Location,
  NgClass,
} from '@angular/common';
import {
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {
  ActivatedRoute,
  Params,
  Router,
} from '@angular/router';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import { Subscription, Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { EPersonListActionConfig } from '../../../access-control/group-registry/group-form/members-list/members-list.component';
import { RequestService } from '../../../core/data/request.service';
import { WorkflowActionDataService } from '../../../core/data/workflow-action-data.service';
import { EPerson } from '../../../core/eperson/models/eperson.model';
import { RouteService } from '../../../core/services/route.service';
import { WorkflowItemDataService } from '../../../core/submission/workflowitem-data.service';
import { ClaimedTaskDataService } from '../../../core/tasks/claimed-task-data.service';
import { SelectReviewerAdvancedWorkflowInfo } from '../../../core/tasks/models/select-reviewer-advanced-workflow-info.model';
import { WorkflowAction } from '../../../core/tasks/models/workflow-action-object.model';
import { ProcessTaskResponse } from '../../../core/tasks/models/process-task-response';
import { ModifyItemOverviewComponent } from '../../../item-page/edit-item-page/modify-item-overview/modify-item-overview.component';
import { hasValue } from '../../../shared/empty.util';
import { NotificationsService } from '../../../shared/notifications/notifications.service';
import { AdvancedWorkflowActionComponent } from '../advanced-workflow-action/advanced-workflow-action.component';
import { ReviewersListComponent } from './reviewers-list/reviewers-list.component';

export const ADVANCED_WORKFLOW_TASK_OPTION_SELECT_REVIEWER = 'submit_select_reviewer';
export const ADVANCED_WORKFLOW_ACTION_SELECT_REVIEWER = 'selectrevieweraction';

/**
 * Página onde gestores de revisão podem atribuir revisores e selecionar um orientador.
 */
@Component({
  selector: 'ds-advanced-workflow-action-select-reviewer',
  templateUrl: './advanced-workflow-action-select-reviewer.component.html',
  styleUrls: ['./advanced-workflow-action-select-reviewer.component.scss'],
  imports: [
    AsyncPipe,
    ModifyItemOverviewComponent,
    NgClass,
    ReviewersListComponent,
    TranslateModule,
  ],
  standalone: true,
})
export class AdvancedWorkflowActionSelectReviewerComponent
  extends AdvancedWorkflowActionComponent
  implements OnInit, OnDestroy {

  /** Permite múltiplos revisores */
  multipleReviewers = true;

  /** Revisores selecionados */
  selectedReviewers: EPerson[] = [];

  /** Orientador selecionado */
  selectedAdvisor: EPerson | null = null;

  /** Configuração dos botões */
  reviewersListActionConfig: EPersonListActionConfig;
  advisorListActionConfig: EPersonListActionConfig;

  /** IDs de grupo */
  groupId?: string | null;
  advisorGroupId?: string | null;

  /** Controle de erro na interface */
  displayError = false;
  advisorError = false;

  /** Assinaturas */
  subs: Subscription[] = [];

  /** Referência ao componente filho (lista de revisores) */
  @ViewChild(ReviewersListComponent)
  reviewersListComponent!: ReviewersListComponent;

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
    super(
      route,
      workflowItemService,
      router,
      routeService,
      notificationsService,
      translationService,
      workflowActionService,
      claimedTaskDataService,
      requestService,
      location,
    );
  }

  ngOnInit(): void {
    super.ngOnInit();

    // Configuração dos botões
    this.reviewersListActionConfig = {
      add: { css: 'btn-outline-primary', disabled: false, icon: 'fas fa-plus' },
      remove: { css: 'btn-outline-danger', disabled: false, icon: 'fas fa-minus' },
    };

    this.advisorListActionConfig = {
      add: { css: 'btn-outline-success', disabled: false, icon: 'fas fa-user-graduate' },
      remove: { css: 'btn-outline-danger', disabled: false, icon: 'fas fa-minus' },
    };

    // Carrega informações da ação
    this.subs.push(
      this.workflowAction$.subscribe((workflowAction: WorkflowAction) => {
        if (workflowAction) {
          const info = (workflowAction.advancedInfo as SelectReviewerAdvancedWorkflowInfo[])[0];
          this.groupId = info.group;
          this.advisorGroupId = info.group;
        } else {
          this.groupId = null;
          this.advisorGroupId = null;
        }
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  /** Tipo da ação */
  getType(): string {
    return ADVANCED_WORKFLOW_ACTION_SELECT_REVIEWER;
  }

  /** Atualiza lista de revisores */
  onSelectedReviewersUpdated(reviewers: EPerson[]): void {
    this.selectedReviewers = reviewers;
    this.displayError = false;
  }

  /** Atualiza orientador */
  onAdvisorSelected(advisor: EPerson): void {
    this.selectedAdvisor = advisor;
    this.advisorError = false;

    this.notificationsService.info(
      this.translationService.instant('advanced-workflow-action.select-reviewer.advisor.selected.title'),
      this.translationService.instant('advanced-workflow-action.select-reviewer.advisor.selected.message', {
        name: advisor.name ?? advisor.email,
      }),
    );
  }

  /** Valida antes de enviar */
  performAction(): void {
    this.displayError = false;
    this.advisorError = false;

    if (this.selectedReviewers.length === 0) {
      this.displayError = true;
      return;
    }

    if (!this.selectedAdvisor) {
      this.advisorError = true;
      return;
    }

    super.performAction();
  }

  /**
   * 🧾 Monta o corpo da requisição no formato correto (multipart/form-data)
   */
  createBody(): FormData {
    const formData = new FormData();

    // ⚠️ O nome abaixo deve ser exatamente igual ao "option id" configurado no workflow.xml
    formData.append(ADVANCED_WORKFLOW_TASK_OPTION_SELECT_REVIEWER, 'true');

    // Revisores
    this.selectedReviewers.forEach((reviewer) => {
      formData.append('eperson', reviewer.id);
    });

    // Orientador
    if (this.selectedAdvisor) {
      formData.append('advisor', this.selectedAdvisor.id);
    }

    return formData;
  }

  /**
   * 🚀 Envia a requisição ao backend corretamente
   */
  sendRequest(id: string): Observable<boolean> {
    const formData = this.createBody();

    // submitTask detecta FormData automaticamente e envia com multipart/form-data
    return this.claimedTaskDataService
      .submitTask(id, formData)
      .pipe(map((response: ProcessTaskResponse) => response.hasSucceeded));
  }

  /** Retorna à tela anterior */
  previousPage(): void {
    let queryParams: Params = this.previousQueryParameters;
    if (!hasValue(queryParams)) {
      queryParams = { configuration: 'workflow' };
    }
    void this.router.navigate(['/mydspace'], { queryParams });
  }
}
