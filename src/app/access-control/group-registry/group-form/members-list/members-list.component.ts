import {
  AsyncPipe,
  NgClass,
} from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
} from '@angular/core';
import {
  ReactiveFormsModule,
  UntypedFormBuilder,
} from '@angular/forms';
import {
  Router,
  RouterLink,
} from '@angular/router';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import {
  BehaviorSubject,
  combineLatest as observableCombineLatest,
  Observable,
  of,
  Subscription,
} from 'rxjs';
import {
  defaultIfEmpty,
  map,
  switchMap,
  take,
} from 'rxjs/operators';

import { DSONameService } from '../../../../core/breadcrumbs/dso-name.service';
import {
  buildPaginatedList,
  PaginatedList,
} from '../../../../core/data/paginated-list.model';
import { RemoteData } from '../../../../core/data/remote-data';
import { EPersonDataService } from '../../../../core/eperson/eperson-data.service';
import { GroupDataService } from '../../../../core/eperson/group-data.service';
import { EPerson } from '../../../../core/eperson/models/eperson.model';
import { EpersonDtoModel } from '../../../../core/eperson/models/eperson-dto.model';
import { Group } from '../../../../core/eperson/models/group.model';
import { PaginationService } from '../../../../core/pagination/pagination.service';
import {
  getAllCompletedRemoteData,
  getFirstCompletedRemoteData,
  getRemoteDataPayload,
} from '../../../../core/shared/operators';
import { BtnDisabledDirective } from '../../../../shared/btn-disabled.directive';
import { ContextHelpDirective } from '../../../../shared/context-help.directive';
import { NotificationsService } from '../../../../shared/notifications/notifications.service';
import { PaginationComponent } from '../../../../shared/pagination/pagination.component';
import { PaginationComponentOptions } from '../../../../shared/pagination/pagination-component-options.model';
import { getEPersonEditRoute } from '../../../access-control-routing-paths';

/**
 * Keys to keep track of specific subscriptions
 */
enum SubKey {
  ActiveGroup,
  Members,
  SearchResults,
}

/**
 * Button configuration
 */
export interface EPersonActionConfig {
  css?: string;
  disabled: boolean;
  icon: string;
}

/**
 * Configuration for add/remove buttons
 */
export interface EPersonListActionConfig {
  add: EPersonActionConfig;
  remove: EPersonActionConfig;
}

@Component({
  selector: 'ds-members-list',
  templateUrl: './members-list.component.html',
  imports: [
    AsyncPipe,
    BtnDisabledDirective,
    ContextHelpDirective,
    NgClass,
    PaginationComponent,
    ReactiveFormsModule,
    RouterLink,
    TranslateModule,
  ],
  standalone: true,
})
export class MembersListComponent implements OnInit, OnDestroy {

  @Input()
  messagePrefix: string;

  @Input()
  actionConfig: EPersonListActionConfig = {
    add: {
      css: 'btn-outline-primary',
      disabled: false,
      icon: 'fas fa-plus fa-fw',
    },
    remove: {
      css: 'btn-outline-danger',
      disabled: false,
      icon: 'fas fa-trash-alt fa-fw',
    },
  };

  /**
   * 🔹 Evento emitido quando um usuário é selecionado como orientador
   */
  @Output() advisorSelected = new EventEmitter<EPerson>();

  /**
   * EPeople being displayed in search result, initially all members, after search result of search
   */
  ePeopleSearch: BehaviorSubject<PaginatedList<EPerson>> = new BehaviorSubject<PaginatedList<EPerson>>(undefined);

  /**
   * List of EPeople members of currently active group being edited
   */
  ePeopleMembersOfGroup: BehaviorSubject<PaginatedList<EpersonDtoModel>> = new BehaviorSubject(undefined);

  /**
   * Pagination config used to display search results
   */
  configSearch: PaginationComponentOptions = Object.assign(new PaginationComponentOptions(), {
    id: 'sml',
    pageSize: 5,
    currentPage: 1,
  });

  /**
   * Pagination config used to display members list
   */
  config: PaginationComponentOptions = Object.assign(new PaginationComponentOptions(), {
    id: 'ml',
    pageSize: 5,
    currentPage: 1,
  });

  subs: Map<SubKey, Subscription> = new Map();
  searchForm;
  currentSearchQuery = '';
  searchDone = false;
  groupBeingEdited: Group;

  readonly getEPersonEditRoute = getEPersonEditRoute;

  constructor(
    protected groupDataService: GroupDataService,
    public ePersonDataService: EPersonDataService,
    protected translateService: TranslateService,
    protected notificationsService: NotificationsService,
    protected formBuilder: UntypedFormBuilder,
    protected paginationService: PaginationService,
    protected router: Router,
    public dsoNameService: DSONameService,
  ) {}

  ngOnInit(): void {
    this.searchForm = this.formBuilder.group({ query: '' });

    this.subs.set(
      SubKey.ActiveGroup,
      this.groupDataService.getActiveGroup().subscribe((activeGroup: Group) => {
        if (activeGroup != null) {
          this.groupBeingEdited = activeGroup;
          this.retrieveMembers(this.config.currentPage);
          this.search({ query: '' });
        }
      })
    );
  }

  /**
   * Retrieve the EPersons that are members of the group
   */
  retrieveMembers(page: number): void {
    this.unsubFrom(SubKey.Members);
    this.subs.set(
      SubKey.Members,
      this.paginationService.getCurrentPagination(this.config.id, this.config).pipe(
        switchMap((currentPagination) =>
          this.ePersonDataService.findListByHref(this.groupBeingEdited._links.epersons.href, {
            currentPage: currentPagination.currentPage,
            elementsPerPage: currentPagination.pageSize,
          })
        ),
        getAllCompletedRemoteData(),
        switchMap((epersonListRD: RemoteData<PaginatedList<EPerson>>) => {
          const dtos$ = observableCombineLatest(
            epersonListRD.payload.page.map((member: EPerson) =>
              observableCombineLatest(this.isMemberOfGroup(member)).pipe(
                map(([isMember]) => {
                  const dto = new EpersonDtoModel();
                  dto.eperson = member;
                  dto.ableToDelete = isMember;
                  return dto;
                })
              )
            )
          );
          return dtos$.pipe(
            defaultIfEmpty([]),
            map((dtos: EpersonDtoModel[]) => buildPaginatedList(epersonListRD.payload.pageInfo, dtos))
          );
        })
      ).subscribe((paginatedListOfDTOs: PaginatedList<EpersonDtoModel>) => {
        this.ePeopleMembersOfGroup.next(paginatedListOfDTOs);
      })
    );
  }

  isMemberOfGroup(_member: EPerson): Observable<boolean> {
    return of(true);
  }

  protected unsubFrom(key: SubKey): void {
    if (this.subs.has(key)) {
      this.subs.get(key).unsubscribe();
      this.subs.delete(key);
    }
  }

  deleteMemberFromGroup(eperson: EPerson): void {
    this.groupDataService.getActiveGroup().pipe(take(1)).subscribe((activeGroup: Group) => {
      if (activeGroup) {
        const response = this.groupDataService.deleteMemberFromGroup(activeGroup, eperson);
        this.showNotifications('deleteMember', response, this.dsoNameService.getName(eperson), activeGroup);
        if (this.currentSearchQuery != null) {
          this.search({ query: this.currentSearchQuery });
        }
      } else {
        this.notificationsService.error(
          this.translateService.get(this.messagePrefix + '.notification.failure.noActiveGroup')
        );
      }
    });
  }

  addMemberToGroup(eperson: EPerson): void {
    this.groupDataService.getActiveGroup().pipe(take(1)).subscribe((activeGroup: Group) => {
      if (activeGroup) {
        const response = this.groupDataService.addMemberToGroup(activeGroup, eperson);
        this.showNotifications('addMember', response, this.dsoNameService.getName(eperson), activeGroup);
        if (this.currentSearchQuery != null) {
          this.search({ query: this.currentSearchQuery });
        }
      } else {
        this.notificationsService.error(
          this.translateService.get(this.messagePrefix + '.notification.failure.noActiveGroup')
        );
      }
    });
  }

  /**
   * ✅ Método funcional: seleciona um usuário como orientador e emite evento
   */
  selectAsAdvisor(eperson: EPerson): void {
    console.debug('[MembersList] Orientador selecionado:', eperson);
    this.advisorSelected.emit(eperson);
  }

  search(data: any): void {
    this.unsubFrom(SubKey.SearchResults);
    this.subs.set(
      SubKey.SearchResults,
      this.paginationService.getCurrentPagination(this.configSearch.id, this.configSearch).pipe(
        switchMap((paginationOptions) => {
          const query = data.query;
          if (query != null && this.currentSearchQuery !== query && this.groupBeingEdited) {
            this.currentSearchQuery = query;
            this.paginationService.resetPage(this.configSearch.id);
          }
          this.searchDone = true;

          return this.ePersonDataService.searchNonMembers(
            this.currentSearchQuery,
            this.groupBeingEdited.id,
            {
              currentPage: paginationOptions.currentPage,
              elementsPerPage: paginationOptions.pageSize,
            },
            false,
            true
          );
        }),
        getAllCompletedRemoteData(),
        getRemoteDataPayload()
      ).subscribe((paginatedListOfEPersons: PaginatedList<EPerson>) => {
        this.ePeopleSearch.next(paginatedListOfEPersons);
      })
    );
  }

  ngOnDestroy(): void {
    for (const key of this.subs.keys()) {
      this.unsubFrom(key);
    }
    this.paginationService.clearPagination(this.config.id);
    this.paginationService.clearPagination(this.configSearch.id);
  }

  showNotifications(messageSuffix: string, response: Observable<RemoteData<any>>, nameObject: string, activeGroup: Group) {
    response.pipe(getFirstCompletedRemoteData()).subscribe((rd: RemoteData<any>) => {
      if (rd.hasSucceeded) {
        this.notificationsService.success(
          this.translateService.get(this.messagePrefix + '.notification.success.' + messageSuffix, {
            name: nameObject,
          })
        );
      } else {
        this.notificationsService.error(
          this.translateService.get(this.messagePrefix + '.notification.failure.' + messageSuffix, {
            name: nameObject,
          })
        );
      }
    });
  }

  clearFormAndResetResult(): void {
    this.searchForm.patchValue({ query: '' });
    this.search({ query: '' });
  }
}
