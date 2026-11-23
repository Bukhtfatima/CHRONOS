import { useId } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { Icon } from '@/components/Icon/Icon';
import { TEMPLATE_SHEETS, UPLOAD_CHECKS } from './importFlow';

export interface TemplateCardProps {
  isDownloading: boolean;
  onDownload: () => void;
}

/** Left card: "1 · Download the template", the six sheets and the upload checks. */
export function TemplateCard({ isDownloading, onDownload }: TemplateCardProps) {
  const checksTitleId = useId();
  return (
    <Card
      title="1 · Download the template"
      subtitle="One workbook with six sheets. Fill it in without renaming any column."
    >
      <Button
        variant="primary"
        fullWidth
        icon="down"
        className="xi-template__download"
        loading={isDownloading}
        loadingText="Downloading…"
        onClick={onDownload}
      >
        Download chronos_template.xlsx
      </Button>

      <dl className="xi-sheets" aria-label="Template sheets and columns">
        {TEMPLATE_SHEETS.map(({ sheet, columns }) => (
          <div key={sheet} className="xi-sheets__item">
            <dt className="xi-sheets__name">{sheet}</dt>
            <dd className="xi-sheets__columns">{columns}</dd>
          </div>
        ))}
      </dl>

      <div className="xi-checks">
        <b className="xi-checks__title" id={checksTitleId}>
          Checked on every upload
        </b>
        <ul className="xi-checks__list" aria-labelledby={checksTitleId}>
          {UPLOAD_CHECKS.map((check) => (
            <li key={check} className="xi-checks__item">
              <Icon name="tick" className="xi-checks__tick" />
              {check}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
