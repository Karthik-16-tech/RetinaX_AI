% RetinaX Telemedicine Workflow Simulation (MATLAB / Simulink)
% Models: Patient Acquisition -> Quality Assessment -> CLAHE Enhancement ->
%         CNN Classification -> U-Net Segmentation -> Specialist Referral -> Review

function simOut = retinax_telemedicine_sim(mode, networkMbps)
    if nargin < 1, mode = 'ai'; end
    if nargin < 2, networkMbps = 25.0; end

    modelName = 'retinax_telemedicine';
    useSimulink = logical(license('test', 'Simulink'));

    if strcmpi(mode, 'ai')
        acqDelay = 0.12;
        qaDelay = 0.18;
        claheDelay = 0.24;
        cnnDelay = 0.42;
        unetDelay = 0.65;
        referralDelay = max(0.05, 1.8 / max(1.0, networkMbps));
        reviewDelay = 24.5;
        throughputHr = 48;
    else
        acqDelay = 0.15;
        qaDelay = 3.20;
        claheDelay = 1.90;
        cnnDelay = 0.0;
        unetDelay = 16.50;
        referralDelay = 14.00;
        reviewDelay = 420.0;
        throughputHr = 8;
    end

    if useSimulink
        try
            if ~bdIsLoaded(modelName)
                new_system(modelName);
                open_system(modelName);
                add_block('simulink/Sources/Constant', [modelName '/ImagePayloadMB'], 'Value', '2.2');
                add_block('simulink/Math Operations/Gain', [modelName '/PipelineLatencyGain'], 'Gain', num2str(cnnDelay + unetDelay + qaDelay + claheDelay));
                add_block('simulink/Sinks/Out1', [modelName '/TotalDelayOut']);
                add_line(modelName, 'ImagePayloadMB/1', 'PipelineLatencyGain/1');
                add_line(modelName, 'PipelineLatencyGain/1', 'TotalDelayOut/1');
                save_system(modelName, fullfile(fileparts(mfilename('fullpath')), [modelName '.slx']));
            end
            sim(modelName, 'StopTime', '1.0');
            sourceTag = 'simulink_model';
        catch
            sourceTag = 'matlab_discrete_adapter';
        end
    else
        sourceTag = 'matlab_discrete_adapter';
    end

    totalDelay = acqDelay + qaDelay + claheDelay + cnnDelay + unetDelay + referralDelay + reviewDelay;
    simOut = struct( ...
        'source', sourceTag, ...
        'acqDelay', acqDelay, ...
        'qaDelay', qaDelay, ...
        'claheDelay', claheDelay, ...
        'cnnDelay', cnnDelay, ...
        'unetDelay', unetDelay, ...
        'referralDelay', referralDelay, ...
        'reviewDelay', reviewDelay, ...
        'totalDelay', totalDelay, ...
        'throughputHr', throughputHr ...
    );
end
