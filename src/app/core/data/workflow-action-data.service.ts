import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { RemoteDataBuildService } from '../cache/builders/remote-data-build.service';
import { ObjectCacheService } from '../cache/object-cache.service';
import { HALEndpointService } from '../shared/hal-endpoint.service';
import { WorkflowAction } from '../tasks/models/workflow-action-object.model';
import { IdentifiableDataService } from './base/identifiable-data.service';
import { RequestService } from './request.service';
import { PostRequest } from '../data/request.models';
import { RemoteData } from '../data/remote-data';

/**
 * Serviço responsável por buscar/enviar dados ao endpoint REST /api/workflowactions
 */
@Injectable({ providedIn: 'root' })
export class WorkflowActionDataService extends IdentifiableDataService<WorkflowAction> {
  protected linkPath = 'workflowactions';

  constructor(
    protected requestService: RequestService,
    protected rdbService: RemoteDataBuildService,
    protected objectCache: ObjectCacheService,
    protected halService: HALEndpointService,
  ) {
    super('workflowactions', requestService, rdbService, objectCache, halService);
  }

  /**
   * 🔹 Executa uma ação de workflow, enviando revisores e (opcionalmente) orientador.
   *
   * @param actionId ID da ação de workflow (ex: 'submit_select_reviewer')
   * @param body Objeto contendo os dados, ex:
   * { submit_select_reviewer: true, eperson: [...], advisor: 'uuid' }
   */
  performActionWithAdvisor(
    actionId: string,
    body: any,
  ): Observable<RemoteData<WorkflowAction>> {
    const requestId = this.requestService.generateRequestId();

    return this.halService.getEndpoint(this.linkPath).pipe(
      switchMap((endpoint: string) => {
        const request = new PostRequest(
          requestId,
          `${endpoint}/${actionId}`,
          JSON.stringify(body),
          { responseType: 'json' },
        );

        this.requestService.send(request);
        return this.rdbService.buildFromRequestUUID<WorkflowAction>(requestId);
      })
    );
  }
}
