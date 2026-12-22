import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import type { ParameterMetadata } from "@aws-sdk/client-ssm";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import FormField from "@cloudscape-design/components/form-field";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { SSMClient } from "@aws-sdk/client-ssm";
import { createSsmService } from "@localconsole/core/ssm";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteParametersModal } from "../components/DeleteParametersModal.tsx";
import { SsmHelp } from "../help.tsx";
import { ParameterValue } from "../components/ParameterValue.tsx";
import { useParameters, useParametersByPath } from "../hooks/useParameters.ts";
import {
  parameterPathSchema,
  RECURSIVE_VALUE,
  SEARCH_PARAMS,
  ssmRoutes,
} from "@localconsole/core/ssm";
import { ssmBaseCrumbs } from "../routes.ts";

const NAME_FIELD = "Name";
const PATH_PLACEHOLDER = "Path, e.g. /app/dev/";
const PATH_FILTER_GRID: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, xs: 6 } },
  { colspan: { default: 12, xs: 6 } },
];

type ParameterRow = ParameterMetadata & { Value?: string };

const nameOf = (parameter: ParameterRow) => parameter.Name ?? "";

const valueOf = (parameter: ParameterRow) => (
  <ParameterValue type={parameter.Type} value={parameter.Value ?? ""} />
);

const parametersElsewhere: OtherRegions = {
  noun: "parameter",
  count: countIn(SSMClient, async (ssm) => (await createSsmService(ssm).listParameters()).length),
};

export function ParameterList() {
  useBreadcrumbs(ssmBaseCrumbs);
  useHelpPanel(SsmHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const path = searchParams.get(SEARCH_PARAMS.path) ?? "";
  const recursive = searchParams.get(SEARCH_PARAMS.recursive) === RECURSIVE_VALUE;
  const pathMode = Boolean(path);
  const [pathDraft, setPathDraft] = useState(path);
  const pathError = parameterPathSchema.safeParse(pathDraft).error?.issues[0]?.message;
  const allParameters = useParameters(!pathMode);
  const byPath = useParametersByPath(path, recursive);
  const parameters = pathMode ? byPath : allParameters;
  const [deleting, setDeleting] = useState(false);

  const writeParam = (name: string, value: string | undefined) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );

  const changePath = (value: string) => {
    setPathDraft(value);
    const parsed = parameterPathSchema.safeParse(value);
    if (parsed.success) writeParam(SEARCH_PARAMS.path, parsed.data);
  };

  const createButton = (
    <Button variant='primary' href={ssmRoutes.createParameter} onFollow={follow}>
      Create parameter
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<ParameterRow>(parameters.data ?? [], {
      filtering: {
        empty: emptyOrError(
          parameters,
          <EmptyState
            title='No parameters'
            otherRegions={pathMode ? undefined : parametersElsewhere}
            description={
              pathMode ? (
                `No parameters under ${path}.`
              ) : (
                <>
                  You don't have any parameters in <RegionName region={region} />.
                </>
              )
            }
            action={createButton}
          />,
        ),
        fields: [NAME_FIELD],
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];

  const nameLink = (parameter: ParameterRow) => (
    <Link href={ssmRoutes.parameter(nameOf(parameter))} onFollow={follow}>
      {nameOf(parameter)}
    </Link>
  );

  const nameColumn: TableProps.ColumnDefinition<ParameterRow> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };

  const wideColumns: TableProps.ColumnDefinition<ParameterRow>[] = [
    nameColumn,
    { id: "type", header: "Type", cell: (p) => p.Type },
    ...(pathMode ? [{ id: "value", header: "Value", cell: valueOf }] : []),
    {
      id: "version",
      header: <FigureHeader>Version</FigureHeader>,
      cell: (p) => <Figure>{p.Version}</Figure>,
    },
    { id: "modified", header: "Last modified", cell: (p) => formatDate(p.LastModifiedDate) },
  ];

  const compactColumns: TableProps.ColumnDefinition<ParameterRow>[] = [
    {
      ...nameColumn,
      cell: (parameter) => (
        <TwoLineCell
          primary={nameLink(parameter)}
          secondary={
            pathMode ? valueOf(parameter) : [parameter.Type, formatDate(parameter.LastModifiedDate)]
          }
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(parameters),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create parameter", primary: true, href: ssmRoutes.createParameter },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={parameters.data ? `(${parameters.data.length})` : undefined}
      description={
        <>
          Configuration values your apps read at run time.
          <br />
          Region: <RegionName region={region} />.
        </>
      }
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Parameters
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<ParameterRow>("parameter", nameOf)}
        trackBy={NAME_FIELD}
        items={items}
        loading={parameters.isLoading}
        loadingText='Loading parameters'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <Grid gridDefinition={PATH_FILTER_GRID}>
            <ListFilter
              {...filterProps}
              label='Find parameters by name or path'
              count={filteredItemsCount}
            />
            <FormField errorText={pathError}>
              <SpaceBetween direction='horizontal' size='s' alignItems='center'>
                <Input
                  type='search'
                  ariaLabel='Path'
                  value={pathDraft}
                  placeholder={PATH_PLACEHOLDER}
                  onChange={({ detail }) => changePath(detail.value)}
                />
                <Checkbox
                  checked={recursive}
                  disabled={!pathMode}
                  onChange={({ detail }) =>
                    writeParam(
                      SEARCH_PARAMS.recursive,
                      detail.checked ? RECURSIVE_VALUE : undefined,
                    )
                  }
                >
                  Include subpaths
                </Checkbox>
              </SpaceBetween>
            </FormField>
          </Grid>
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteParametersModal
          names={selected.map(nameOf)}
          onDismiss={() => setDeleting(false)}
          onDone={() => {
            setDeleting(false);
            actions.setSelectedItems([]);
          }}
        />
      )}
    </div>
  );
}
